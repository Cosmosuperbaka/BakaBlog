import { bodyOf, matcher, type Piece, passage, pieces } from './passage.ts';
import { say as write } from './say.ts';
import { startTypeset } from './typeset.ts';

/**
 * 搜索页：用构建时生成的 Pagefind 索引在浏览器里查。查询写进地址栏的 ?q=，刷新与分享都能复现。
 *
 * Pagefind 对中文按字词切分，普通查询会被「的」「不」这样的零散词命中。
 * 所以含汉字、不含空格的连续查询要在候选里再核一遍：标题或正文里确有整串才算命中。
 */

interface PagefindResult {
	url: string;
	content: string;
	excerpt: string;
	meta: { title?: string; kind?: string };
}
/** 收拾好、可以放进页面的一条结果。 */
interface Found {
	url: string;
	title: string;
	kind: string | undefined;
	body: string;
	/** 要标出来的词。 */
	pattern: RegExp | null;
}
interface Pagefind {
	init(): Promise<void>;
	debouncedSearch(query: string): Promise<{
		results: { data(): Promise<PagefindResult> }[];
	} | null>;
}

const form = document.querySelector<HTMLFormElement>('form[data-seek]');
const input = form?.querySelector<HTMLInputElement>('input[name="q"]');
const state = document.querySelector<HTMLElement>('[data-seek-state]');
const list = document.querySelector<HTMLOListElement>('[data-seek-list]');
const shown = 20;
const batch = 10;

const wantsWhole = (query: string) =>
	/\p{Script=Han}/u.test(query) && !/\s/u.test(query) && !query.includes('"');

if (form && input && state && list) {
	let engine: Promise<Pagefind> | null = null;
	const load = () => {
		// 索引在构建最后一步才生成，路径不交给打包器解析。
		const path = '/pagefind/pagefind.js';
		engine ??= import(/* @vite-ignore */ path)
			.then(async (module: Pagefind) => {
				await module.init();
				return module;
			})
			.catch((error: unknown) => {
				// 失败的结果不缓存，下一次输入重新载入。
				engine = null;
				throw error;
			});
		return engine;
	};

	/** Pagefind 认出的词以它标出来的为准：同一个词根的变形也算。 */
	const marked = (excerpt: string) => {
		const holder = document.createElement('template');
		holder.innerHTML = excerpt;
		return [...holder.content.querySelectorAll('mark')].map((mark) => mark.textContent);
	};
	const ink = (parts: Piece[]) =>
		parts.map(({ text, hit }) => {
			if (!hit) return text;
			const mark = document.createElement('mark');
			mark.textContent = text;
			return mark;
		});

	const card = ({ url, kind, title: name, body, pattern }: Found) => {
		const item = document.createElement('li');
		const link = document.createElement('a');
		link.className = 'hit ui-line ui-line--live';
		link.href = url;
		link.dataset.post = '';
		const title = document.createElement('strong');
		title.className = 'hit__title';
		title.dataset.font = 'bold';
		title.dataset.title = '';
		title.append(...ink(pieces(name, pattern)));
		link.append(title);
		if (kind) {
			const label = document.createElement('span');
			label.className = 'hit__kind';
			label.textContent = kind;
			link.append(label);
		}
		const excerpt = document.createElement('span');
		excerpt.className = 'hit__excerpt ui-text';
		excerpt.append(...ink(passage(body, pattern)));
		link.append(excerpt);
		item.append(link);
		return item;
	};

	const say = (...parts: (string | Node)[]) => write(state, ...parts);
	/** 边打字边换结果：上一轮就在的留在原处，只有新找到的才升起，不让整列跟着每个字闪一遍。 */
	const show = (results: Found[]) => {
		const before = new Set([...list.querySelectorAll('a')].map((link) => link.pathname));
		let order = 0;
		const items = results.map((result) => {
			const item = card(result);
			const link = item.querySelector('a');
			if (link && !before.has(link.pathname)) {
				item.className = 'ui-rise';
				item.style.setProperty('--i', String(Math.min(order++, 8)));
			}
			return item;
		});
		list.replaceChildren(...items);
		void startTypeset();
	};
	const empty = (query: string) => {
		const posts = document.createElement('a');
		posts.href = state.dataset.posts ?? '/';
		posts.textContent = '文章';
		say(`没有找到「${query}」。换个说法，或者去`, posts, '页按时间找。');
	};

	let latest = 0;
	const run = async (query: string) => {
		const ticket = ++latest;
		const url = new URL(location.href);
		if (query) url.searchParams.set('q', query);
		else url.searchParams.delete('q');
		history.replaceState(history.state, '', url);
		if (!query) {
			say();
			list.replaceChildren();
			return;
		}
		// 已经有结果时不改口，免得每打一个字状态都跳一下。
		if (!list.childElementCount) say('正在找……');
		try {
			const search = await (await load()).debouncedSearch(query);
			// 打字过程中被新的查询取代时，Pagefind 返回 null；更早的结果晚到也直接丢掉。
			if (!search || ticket !== latest) return;
			const whole = wantsWhole(query) ? matcher([query]) : null;
			const read = async (hit: { data(): Promise<PagefindResult> }): Promise<Found> => {
				const { url, content, excerpt, meta } = await hit.data();
				const title = meta.title || url;
				return {
					url,
					title,
					kind: meta.kind,
					body: bodyOf(content, title),
					pattern:
						whole ?? matcher([...marked(excerpt), ...query.replaceAll('"', ' ').split(/\s+/u)]),
				};
			};
			let results: Found[];
			let total = search.results.length;
			let more = total > shown;
			if (whole) {
				// 先筛再取前 20 条：筛出第 21 条就不再往下读，总数写作「以上」。
				const kept: Found[] = [];
				for (let from = 0; from < search.results.length && kept.length <= shown; from += batch) {
					const page = await Promise.all(search.results.slice(from, from + batch).map(read));
					if (ticket !== latest) return;
					kept.push(
						...page.filter(({ title, body }) =>
							[title, body].some((text) => text.search(whole) >= 0),
						),
					);
				}
				more = kept.length > shown;
				total = kept.length;
				results = kept.slice(0, shown);
			} else {
				results = await Promise.all(search.results.slice(0, shown).map(read));
				if (ticket !== latest) return;
			}
			show(results);
			if (total === 0) empty(query);
			else if (whole && more) say(`找到 ${shown} 处以上，先列出前 ${shown} 处。`);
			else say(`找到 ${total} 处${more ? `，先列出前 ${shown} 处` : ''}。`);
		} catch (error) {
			if (ticket !== latest) return;
			list.replaceChildren();
			say('搜索索引没能载入，稍后再试。');
			throw error;
		}
	};

	form.addEventListener('submit', (event) => {
		event.preventDefault();
		void run(input.value.trim());
	});
	// 输入法组字途中框里是半截拼音，等选定了字再查。
	input.addEventListener('input', (event) => {
		if (!(event as InputEvent).isComposing) void run(input.value.trim());
	});
	input.addEventListener('compositionend', () => void run(input.value.trim()));
	const initial = new URLSearchParams(location.search).get('q')?.trim() ?? '';
	input.value = initial;
	if (initial) void run(initial);
	// 触屏上聚焦会弹出键盘盖住半屏，留给读者自己点。
	else if (matchMedia('(pointer: fine)').matches) input.focus();
}
