import { say as write } from './say.ts';

/**
 * 搜索页：用构建时生成的 Pagefind 索引在浏览器里查。查询写进地址栏的 ?q=，刷新与分享都能复现。
 * 摘要只留下命中处的 <mark>，其余标签一律去掉再放进页面。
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

/** 统一组合形式、去掉零宽空格。 */
const clean = (text: string) => text.normalize('NFC').replaceAll('​', '');
/** 比较用的写法：再不分大小写。 */
const fold = (text: string) => clean(text).toLowerCase();

/** Pagefind 在没有句末标点的块之间补半角「. 」，中文里换成顿挫。 */
const joint = /(?<=\p{Script=Han}(?:<\/mark>)?)\.\s*|\.\s+(?=\p{Script=Han})/gu;
const tidy = (text: string) => text.replace(joint, '，');
const tidyEnd = (text: string) => tidy(text).replace(/，$/u, '');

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

	/** 索引里的正文以题名开头，摘要不再重复一遍。查询结果里可能夹着 <mark>，比较时跳过标签。 */
	const dropTitle = (html: string, title = '') => {
		let at = 0;
		for (const char of title) {
			while (html[at] === '<') at = html.indexOf('>', at) + 1;
			if (!html.startsWith(char, at)) return html;
			at += char.length;
		}
		return html.slice(at).replace(/^(?:<\/mark>)?[.\s]*/u, '');
	};
	/** 围绕整串查询词截一段正文，命中处加 mark；整串只在标题里时取正文开头。 */
	const snippet = ({ content, meta }: PagefindResult, whole: string) => {
		const text = clean(dropTitle(content, meta.title));
		const lower = text.toLowerCase();
		const needle = fold(whole);
		const at = lower.length === text.length ? lower.indexOf(needle) : -1;
		const fragment = document.createDocumentFragment();
		if (at < 0) {
			const head = text.slice(0, 90);
			fragment.append(tidyEnd(head) + (text.length > head.length ? '…' : ''));
			return fragment;
		}
		const end = at + needle.length;
		const from = Math.max(0, at - 30);
		const to = Math.min(text.length, end + 60);
		const mark = document.createElement('mark');
		mark.textContent = text.slice(at, end);
		fragment.append(
			(from > 0 ? '…' : '') + tidy(text.slice(from, at)),
			mark,
			tidyEnd(text.slice(end, to)) + (to < text.length ? '…' : ''),
		);
		return fragment;
	};

	const card = (result: PagefindResult, whole: string | null) => {
		const item = document.createElement('li');
		const link = document.createElement('a');
		link.className = 'hit ui-line ui-line--live';
		link.href = result.url;
		link.dataset.post = '';
		const title = document.createElement('strong');
		title.className = 'hit__title';
		title.dataset.font = 'bold';
		title.dataset.title = '';
		title.textContent = result.meta.title || result.url;
		link.append(title);
		if (result.meta.kind) {
			const kind = document.createElement('span');
			kind.className = 'hit__kind';
			kind.textContent = result.meta.kind;
			link.append(kind);
		}
		const excerpt = document.createElement('span');
		excerpt.className = 'hit__excerpt';
		if (whole) excerpt.append(snippet(result, whole));
		else
			excerpt.innerHTML = tidyEnd(
				dropTitle(result.excerpt.replace(/<(?!\/?mark>)[^>]*>/giu, ''), result.meta.title),
			);
		link.append(excerpt);
		item.append(link);
		return item;
	};

	const say = (...parts: (string | Node)[]) => write(state, ...parts);
	/** 边打字边换结果：上一轮就在的留在原处，只有新找到的才升起，不让整列跟着每个字闪一遍。 */
	const show = (results: PagefindResult[], whole: string | null) => {
		const before = new Set([...list.querySelectorAll('a')].map((link) => link.pathname));
		let order = 0;
		const items = results.map((result) => {
			const item = card(result, whole);
			const link = item.querySelector('a');
			if (link && !before.has(link.pathname)) {
				item.className = 'ui-rise';
				item.style.setProperty('--i', String(Math.min(order++, 8)));
			}
			return item;
		});
		list.replaceChildren(...items);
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
			const whole = wantsWhole(query) ? query : null;
			let results: PagefindResult[];
			let total = search.results.length;
			let more = total > shown;
			if (whole) {
				// 先筛再取前 20 条：筛出第 21 条就不再往下读，总数写作「以上」。
				const needle = fold(whole);
				const kept: PagefindResult[] = [];
				for (let from = 0; from < search.results.length && kept.length <= shown; from += batch) {
					const page = await Promise.all(
						search.results.slice(from, from + batch).map((hit) => hit.data()),
					);
					if (ticket !== latest) return;
					for (const data of page)
						if (fold(data.meta.title ?? '').includes(needle) || fold(data.content).includes(needle))
							kept.push(data);
				}
				more = kept.length > shown;
				total = kept.length;
				results = kept.slice(0, shown);
			} else {
				results = await Promise.all(search.results.slice(0, shown).map((hit) => hit.data()));
				if (ticket !== latest) return;
			}
			show(results, whole);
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
