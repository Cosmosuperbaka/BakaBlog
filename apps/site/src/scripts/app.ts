// 全站交互。页面由 ClientRouter 切换，文档级的监听只绑一次，页面级的在每次 page-load 重新绑定。

const reducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

/** 有 View Transitions 且用户没有要求减少动效时走过渡，否则直接执行。 */
function withTransition(update: () => void, className?: string) {
	if (!document.startViewTransition || reducedMotion()) {
		update();
		return;
	}
	const root = document.documentElement;
	if (className) root.classList.add(className);
	const transition = document.startViewTransition(update);
	if (className) transition.finished.finally(() => root.classList.remove(className));
}

// ── 主题 ──────────────────────────────────────────────
document.addEventListener('click', (event) => {
	const button = (event.target as Element).closest('[data-theme-toggle]');
	if (!button) return;
	const root = document.documentElement;
	const next = root.dataset.theme === 'dark' ? 'light' : 'dark';
	const box = button.getBoundingClientRect();
	root.style.setProperty('--reveal-x', `${box.left + box.width / 2}px`);
	root.style.setProperty('--reveal-y', `${box.top + box.height / 2}px`);
	withTransition(() => {
		root.dataset.theme = next;
		localStorage.setItem('theme', next);
	}, 'theme-switching');
});

// ── 搜索 ──────────────────────────────────────────────
interface PagefindResult {
	url: string;
	excerpt: string;
	meta: { title?: string };
}
interface Pagefind {
	init(): Promise<void>;
	debouncedSearch(
		query: string,
		options?: object,
		wait?: number,
	): Promise<{ results: { data(): Promise<PagefindResult> }[] } | null>;
}
let pagefind: Promise<Pagefind> | undefined;

function loadPagefind(): Promise<Pagefind> {
	// 索引在构建后才生成，路径不经打包器解析。
	const path = '/pagefind/pagefind.js';
	pagefind ??= import(/* @vite-ignore */ path).then(async (module: Pagefind) => {
		await module.init();
		return module;
	});
	return pagefind;
}

const searchDialog = () => document.querySelector<HTMLDialogElement>('[data-search]');

function openSearch() {
	const dialog = searchDialog();
	if (!dialog || dialog.open) return;
	dialog.showModal();
	dialog.querySelector('input')?.select();
	loadPagefind().catch(() => undefined);
}

function closeWithMotion(dialog: HTMLDialogElement) {
	if (!dialog.open) return;
	if (reducedMotion()) {
		dialog.close();
		return;
	}
	dialog.classList.add('is-closing');
	setTimeout(() => {
		dialog.classList.remove('is-closing');
		dialog.close();
	}, 170);
}

function hint(container: Element, text: string) {
	const p = document.createElement('p');
	p.className = 'search-hint';
	p.textContent = text;
	container.replaceChildren(p);
}

async function runSearch(query: string) {
	const container = document.querySelector('[data-search-results]');
	if (!container) return;
	if (!query.trim()) {
		hint(container, '输入关键词开始搜索。');
		return;
	}
	let engine: Pagefind;
	try {
		engine = await loadPagefind();
	} catch {
		hint(container, '搜索索引在构建后才生成，开发模式下不可用。');
		return;
	}
	const search = await engine.debouncedSearch(query, {}, 160);
	// 返回 null 表示这次查询已被更新的输入取代。
	if (!search) return;
	const results = await Promise.all(search.results.slice(0, 8).map((result) => result.data()));
	if (results.length === 0) {
		hint(container, `没有找到和「${query}」有关的文章，换个词试试。`);
		return;
	}
	container.replaceChildren(
		...results.map((result, index) => {
			const link = document.createElement('a');
			link.href = result.url;
			link.style.setProperty('--i', String(index));
			const title = document.createElement('strong');
			title.textContent = result.meta.title ?? result.url;
			const excerpt = document.createElement('span');
			// 摘录来自本站构建出的索引，其中只有 pagefind 插入的 <mark> 标记。
			excerpt.innerHTML = result.excerpt;
			link.append(title, excerpt);
			return link;
		}),
	);
}

document.addEventListener('click', (event) => {
	const target = event.target as Element;
	if (target.closest('[data-search-open]')) openSearch();
	const dialog = searchDialog();
	if (!dialog) return;
	// 点到面板外的遮罩，或点了关闭、点了某条结果，都收起面板。
	if (
		target === dialog ||
		target.closest('[data-search-close]') ||
		target.closest('.search-results a')
	)
		closeWithMotion(dialog);
});
document.addEventListener('input', (event) => {
	const input = event.target as HTMLInputElement;
	if (input.closest('[data-search]')) void runSearch(input.value);
});
document.addEventListener('keydown', (event) => {
	const typing = (event.target as Element).closest('input, textarea, [contenteditable]');
	if ((event.key === '/' && !typing) || (event.key === 'k' && (event.ctrlKey || event.metaKey))) {
		event.preventDefault();
		openSearch();
	}
});
document.addEventListener(
	'cancel',
	(event) => {
		const dialog = event.target as HTMLDialogElement;
		if (dialog.matches('[data-search]')) {
			event.preventDefault();
			closeWithMotion(dialog);
		}
	},
	true,
);

// ── 灯箱 ──────────────────────────────────────────────
// 点开时让原图与大图共用一个过渡名，浏览器负责从原位置放大过去。
document.addEventListener('click', (event) => {
	const target = event.target as HTMLElement;
	const dialog = document.querySelector<HTMLDialogElement>('[data-lightbox]');
	const large = dialog?.querySelector('img');
	if (!dialog || !large) return;

	if (dialog.open && (target === dialog || target === large)) {
		const origin = document.querySelector<HTMLElement>('[data-zoom-origin]');
		withTransition(() => {
			dialog.close();
			if (origin) origin.style.viewTransitionName = 'zoomed-image';
		});
		// 过渡取完快照后，原图不再需要名字。
		requestAnimationFrame(() =>
			setTimeout(() => {
				if (origin) {
					origin.style.viewTransitionName = '';
					origin.removeAttribute('data-zoom-origin');
				}
			}, 600),
		);
		return;
	}

	const image = target.closest<HTMLImageElement>('img[data-zoomable]');
	if (!image) return;
	image.dataset.zoomOrigin = '';
	image.style.viewTransitionName = 'zoomed-image';
	withTransition(() => {
		image.style.viewTransitionName = '';
		large.src = image.currentSrc || image.src;
		large.alt = image.alt;
		dialog.showModal();
	});
});

// ── 代码块复制 ────────────────────────────────────────
document.addEventListener('click', async (event) => {
	const button = (event.target as Element).closest<HTMLButtonElement>('[data-copy]');
	if (!button) return;
	const code = button.closest('.code-block')?.querySelector('pre')?.textContent ?? '';
	try {
		await navigator.clipboard.writeText(code);
		button.dataset.state = 'done';
		button.textContent = '已复制';
	} catch {
		button.dataset.state = 'failed';
		button.textContent = '复制失败，请手动选择';
	}
	setTimeout(() => {
		delete button.dataset.state;
		button.textContent = '复制';
	}, 1800);
});

// ── 复制链接 ──────────────────────────────────────────
document.addEventListener('click', async (event) => {
	const button = (event.target as Element).closest<HTMLButtonElement>('[data-copy-link]');
	if (!button) return;
	const label = button.querySelector('[data-label]') ?? button;
	const original = label.textContent;
	try {
		await navigator.clipboard.writeText(button.dataset.copyLink || location.href);
		label.textContent = '链接已复制';
	} catch {
		label.textContent = '复制失败';
	}
	setTimeout(() => {
		label.textContent = original;
	}, 1800);
});

// ── 每个页面各自的绑定 ────────────────────────────────
let revealObserver: IntersectionObserver | undefined;
let tocObserver: IntersectionObserver | undefined;

function setupReveal() {
	revealObserver?.disconnect();
	revealObserver = new IntersectionObserver(
		(entries) => {
			for (const entry of entries) {
				if (!entry.isIntersecting) continue;
				entry.target.classList.add('is-in');
				revealObserver?.unobserve(entry.target);
			}
		},
		{ rootMargin: '0px 0px -8% 0px' },
	);
	for (const element of document.querySelectorAll('[data-reveal]')) revealObserver.observe(element);
}

function setupCodeBlocks() {
	for (const pre of document.querySelectorAll<HTMLPreElement>('.prose pre')) {
		if (pre.parentElement?.classList.contains('code-block')) continue;
		const wrapper = document.createElement('div');
		wrapper.className = 'code-block';
		const bar = document.createElement('div');
		bar.className = 'code-bar';
		const language = document.createElement('span');
		language.textContent = pre.dataset.language ?? '';
		const copy = document.createElement('button');
		copy.type = 'button';
		copy.dataset.copy = '';
		copy.textContent = '复制';
		bar.append(language, copy);
		pre.replaceWith(wrapper);
		wrapper.append(bar, pre);
	}
}

/** 目录跟随：标出正在阅读的小节，并把指示条滑到它旁边。 */
function setupToc() {
	tocObserver?.disconnect();
	const toc = document.querySelector<HTMLElement>('[data-toc]');
	if (!toc) return;
	const links = new Map<string, HTMLAnchorElement>();
	for (const link of toc.querySelectorAll<HTMLAnchorElement>('a[href^="#"]')) {
		links.set(decodeURIComponent(link.hash.slice(1)), link);
	}
	const visible = new Set<string>();
	const activate = (id: string) => {
		const link = links.get(id);
		if (!link) return;
		for (const other of links.values()) other.removeAttribute('aria-current');
		link.setAttribute('aria-current', 'location');
		toc.style.setProperty('--marker-top', `${link.offsetTop}px`);
		toc.style.setProperty('--marker-height', `${link.offsetHeight}px`);
		toc.dataset.active = '';
	};
	tocObserver = new IntersectionObserver(
		(entries) => {
			for (const entry of entries) {
				if (entry.isIntersecting) visible.add(entry.target.id);
				else visible.delete(entry.target.id);
			}
			const first = [...links.keys()].find((id) => visible.has(id));
			if (first) activate(first);
		},
		{ rootMargin: '-12% 0px -70% 0px' },
	);
	for (const id of links.keys()) {
		const heading = document.getElementById(id);
		if (heading) tocObserver.observe(heading);
	}
}

document.addEventListener('astro:page-load', () => {
	setupReveal();
	setupCodeBlocks();
	setupToc();
});
