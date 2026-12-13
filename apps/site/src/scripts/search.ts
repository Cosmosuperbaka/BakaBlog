/**
 * 搜索页：用构建时生成的 Pagefind 索引在浏览器里查。查询写进地址栏的 ?q=，刷新与分享都能复现。
 * 结果的摘要由 Pagefind 生成，只留下它标记命中的 <mark>，其余标签一律去掉再放进页面。
 */

interface PagefindResult {
	url: string;
	excerpt: string;
	meta: { title?: string };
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

if (form && input && state && list) {
	let engine: Promise<Pagefind> | null = null;
	const load = () => {
		// 索引在构建最后一步才生成，路径不交给打包器解析。
		const path = '/pagefind/pagefind.js';
		engine ??= import(/* @vite-ignore */ path).then(async (module: Pagefind) => {
			await module.init();
			return module;
		});
		return engine;
	};

	const card = (result: PagefindResult) => {
		const item = document.createElement('li');
		const link = document.createElement('a');
		link.className = 'ui-hit';
		link.href = result.url;
		const title = document.createElement('strong');
		title.className = 'ui-hit__title';
		title.textContent = result.meta.title || result.url;
		const path = document.createElement('span');
		path.className = 'ui-hit__path';
		path.textContent = decodeURI(result.url);
		const excerpt = document.createElement('span');
		excerpt.className = 'ui-hit__excerpt';
		excerpt.innerHTML = result.excerpt.replace(/<(?!\/?mark>)[^>]*>/giu, '');
		link.append(title, path, excerpt);
		item.append(link);
		return item;
	};

	let latest = 0;
	const run = async (query: string) => {
		const ticket = ++latest;
		const url = new URL(location.href);
		if (query) url.searchParams.set('q', query);
		else url.searchParams.delete('q');
		history.replaceState(history.state, '', url);
		if (!query) {
			state.textContent = '';
			list.replaceChildren();
			return;
		}
		state.textContent = '正在找……';
		try {
			const search = await (await load()).debouncedSearch(query);
			// 打字过程中被新的查询取代时，Pagefind 返回 null；更早的结果晚到也直接丢掉。
			if (!search || ticket !== latest) return;
			const results = await Promise.all(search.results.slice(0, shown).map((hit) => hit.data()));
			if (ticket !== latest) return;
			list.replaceChildren(...results.map(card));
			const total = search.results.length;
			state.textContent =
				total === 0
					? `没有找到「${query}」。换个说法，或者去归档里翻翻。`
					: `找到 ${total} 处${total > shown ? `，先列出前 ${shown} 处` : ''}。`;
		} catch (error) {
			if (ticket !== latest) return;
			list.replaceChildren();
			state.textContent = '搜索索引没能载入，稍后再试。';
			throw error;
		}
	};

	form.addEventListener('submit', (event) => {
		event.preventDefault();
		void run(input.value.trim());
	});
	input.addEventListener('input', () => void run(input.value.trim()));
	const initial = new URLSearchParams(location.search).get('q')?.trim() ?? '';
	input.value = initial;
	if (initial) void run(initial);
}
