export type Root = Document | ShadowRoot | HTMLElement;
let sequence = 0;
const margin = 480;
const firstBatch = 24;

interface Engine {
	batch(elements: HTMLElement[], generation: string, retry: (element: HTMLElement) => void): void;
	reset(elements: Iterable<HTMLElement>): void;
	/** 上一次排这一段时的宽度。 */
	width(element: HTMLElement): number | undefined;
	/** 新到的字体如果用在排过的段落里，就丢掉量过的字宽并返回 true。 */
	forget(families: string[]): boolean;
}
const own = '.bt-run,.bt-break';
/** 计算样式里的宽度只写到千分位，观察器给的是原数，差这一丝不算换宽。版面的最小单位是 1/64 像素。 */
const differs = (a: number, b: number) => Math.abs(a - b) > 0.01;

export function watch(root: Root, selector: string, engine: Engine) {
	const { batch, reset } = engine;
	const managed = new Map<HTMLElement, { width?: number; near?: boolean }>();
	const urgent = new Set<HTMLElement>();
	const idle = new Set<HTMLElement>();
	const prefix = `${++sequence}-`;
	let version = 0;
	const rule = document.createElement('style');
	const scope = root.getRootNode();
	const container = scope instanceof ShadowRoot ? scope : document.head;
	container.append(rule);
	let frame = 0,
		timer = 0,
		limit = 2;
	function run(queue: Set<HTMLElement>, budget: number) {
		const elements: HTMLElement[] = [];
		for (const element of queue) {
			queue.delete(element);
			elements.push(element);
			if (elements.length >= limit) break;
		}
		const start = performance.now();
		batch(elements, prefix + version, retry);
		const elapsed = performance.now() - start;
		limit = Math.max(
			1,
			Math.min(12, limit + 1, Math.floor((elements.length * budget) / (elapsed || 1))),
		);
		schedule();
	}
	function schedule() {
		if (urgent.size) {
			if (!frame)
				frame = requestAnimationFrame(() => {
					frame = 0;
					run(urgent, 4);
				});
		} else if (idle.size && !timer) {
			const tick = (deadline?: IdleDeadline) => {
				timer = 0;
				if (urgent.size || (!deadline?.didTimeout && (deadline?.timeRemaining() ?? 4) < 2))
					schedule();
				else run(idle, 3);
			};
			timer = window.requestIdleCallback
				? window.requestIdleCallback(tick, { timeout: 250 })
				: window.setTimeout(tick, 16);
		}
	}
	function enqueue(element: HTMLElement) {
		urgent.delete(element);
		idle.delete(element);
		(managed.get(element)?.near ? urgent : idle).add(element);
	}
	function retry(element: HTMLElement) {
		enqueue(element);
		schedule();
	}
	const intersection = new IntersectionObserver(
		(entries) => {
			for (const entry of entries) {
				const element = entry.target as HTMLElement;
				const item = managed.get(element);
				if (!item) continue;
				const first = item.near === undefined;
				item.near = entry.isIntersecting;
				if (first || idle.has(element) || urgent.has(element)) enqueue(element);
			}
			schedule();
		},
		{ rootMargin: `${margin}px` },
	);
	const resize = new ResizeObserver((entries) => {
		let changed = false;
		for (const { target, contentRect } of entries) {
			const element = target as HTMLElement;
			const item = managed.get(element);
			if (!item) continue;
			// 直接接管的段落可能在第一次尺寸通知前就换宽。
			const previous = item.width ?? engine.width(element);
			if (previous !== undefined && differs(previous, contentRect.width)) changed = true;
			item.width = contentRect.width;
		}
		if (changed) renew();
	});
	/** 全部重排。还没轮到的段落先交还给浏览器折行，免得沿用旧宽度的断行。 */
	function renew() {
		const stale = `[data-bt^="${prefix}"]:not([data-bt="${prefix}${++version}"])`;
		rule.textContent = `@media not print {${stale}{white-space:normal!important}${stale} .bt-run{margin-inline-start:0!important;letter-spacing:inherit!important;word-spacing:inherit!important}${stale} .bt-break{display:none}}`;
		for (const element of managed.keys()) enqueue(element);
		schedule();
	}
	function add(element: HTMLElement) {
		if (managed.has(element)) return;
		managed.set(element, {});
		intersection.observe(element);
		resize.observe(element);
	}
	/**
	 * 赶在画出来之前排好，不先闪一下浏览器自己排的样子：不多时一次读写，多了只先排首屏附近，
	 * 其余仍由观察器分批处理。首次交叉通知可能晚许多帧，已处理的块收到时只更新远近。
	 */
	function prompt(elements: readonly HTMLElement[]) {
		const ready: HTMLElement[] = [];
		const short = elements.length <= firstBatch;
		let remaining = 4096;
		for (const element of elements) {
			const item = managed.get(element);
			const box = element.getBoundingClientRect();
			if (!item || !box.width || !box.height) continue;
			const near = box.bottom >= -margin && box.top <= window.innerHeight + margin;
			if (!short && !near) continue;
			const length = element.textContent.length;
			if (length > remaining) continue;
			remaining -= length;
			item.near = near;
			ready.push(element);
			if (!remaining || ready.length >= firstBatch) break;
		}
		if (ready.length) batch(ready, prefix + version, retry);
	}
	const mutations = new MutationObserver((records) => {
		const before = new Set(managed.keys());
		let removed = false;
		for (const record of records) {
			for (const node of record.removedNodes) {
				if (node instanceof HTMLElement && !node.matches(own)) removed = true;
			}
			for (const node of record.addedNodes) {
				if (!(node instanceof HTMLElement) || node.matches(own) || !root.contains(node)) continue;
				if (node.matches(selector)) add(node);
				node.querySelectorAll<HTMLElement>(selector).forEach(add);
			}
		}
		if (removed) {
			if (!rule.parentNode) container.append(rule);
			for (const element of managed.keys()) {
				if (root.contains(element)) continue;
				intersection.unobserve(element);
				resize.unobserve(element);
				for (const set of [urgent, idle, managed]) set.delete(element);
				reset([element]);
			}
		}
		prompt([...managed.keys()].filter((element) => !before.has(element)));
		schedule();
	});
	root.querySelectorAll<HTMLElement>(selector).forEach(add);
	prompt([...managed.keys()]);
	mutations.observe(root, { subtree: true, childList: true });
	schedule();
	// 正文字体晚到时，先前按回退字体量的宽度全部作废；无关的字体不必重排。
	const fonts = (root.ownerDocument ?? document).fonts;
	const refresh = (event: Event) => {
		const { fontfaces = [] } = event as Partial<FontFaceSetLoadEvent>;
		if (engine.forget(fontfaces.map(({ family }) => family.replace(/^["']|["']$/gu, '')))) renew();
	};
	fonts.addEventListener('loadingdone', refresh);
	return () => {
		fonts.removeEventListener('loadingdone', refresh);
		mutations.disconnect();
		resize.disconnect();
		intersection.disconnect();
		cancelAnimationFrame(frame);
		if (window.cancelIdleCallback) window.cancelIdleCallback(timer);
		else clearTimeout(timer);
		reset(managed.keys());
		managed.clear();
		rule.remove();
	};
}
