export type Root = Document | ShadowRoot | HTMLElement;
let sequence = 0;
const margin = 480;
const firstBatch = 24;

export function watch(
	root: Root,
	selector: string,
	batch: (
		elements: HTMLElement[],
		generation: string,
		retry: (element: HTMLElement) => void,
	) => void,
	reset: (elements: Iterable<HTMLElement>) => void,
	measuredWidth: (element: HTMLElement) => number | undefined,
) {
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
			const previous = item.width ?? measuredWidth(element);
			if (previous !== undefined && previous !== contentRect.width) changed = true;
			item.width = contentRect.width;
		}
		if (!changed) return;
		const stale = `[data-bt^="${prefix}"]:not([data-bt="${prefix}${++version}"])`;
		rule.textContent = `@media screen {${stale}{white-space:normal;text-align:revert;text-spacing-trim:normal;text-autospace:normal;--bt-cut:none;--bt-spacing:normal;--bt-margin:0;--bt-variant:normal;--bt-marker:none;--bt-fill:currentColor}}`;
		for (const element of managed.keys()) enqueue(element);
		schedule();
	});
	function add(element: HTMLElement) {
		if (managed.has(element)) return;
		managed.set(element, {});
		intersection.observe(element);
		resize.observe(element);
	}
	const mutations = new MutationObserver((records) => {
		let removed = false;
		for (const record of records) {
			for (const node of record.removedNodes) {
				if (node instanceof HTMLElement && !node.matches('.bt-adjust,.bt-cut,.bt-break'))
					removed = true;
			}
			for (const node of record.addedNodes) {
				if (
					!(node instanceof HTMLElement) ||
					node.matches('.bt-adjust,.bt-cut,.bt-break') ||
					!root.contains(node)
				)
					continue;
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
		schedule();
	});
	root.querySelectorAll<HTMLElement>(selector).forEach(add);
	// 首次交叉通知可能比字体就绪晚许多帧。短文一次读写，长文只先排首屏附近，
	// 其余仍由观察器分批处理。已处理的块收到首次通知时只更新远近。
	const initial: HTMLElement[] = [];
	const short = managed.size <= firstBatch;
	let remaining = 4096;
	for (const [element, item] of managed) {
		const box = element.getBoundingClientRect();
		if (!box.width || !box.height) continue;
		const near = box.bottom >= -margin && box.top <= window.innerHeight + margin;
		if (!short && !near) continue;
		const length = element.textContent.length;
		if (length > remaining) continue;
		remaining -= length;
		item.near = near;
		initial.push(element);
		if (!remaining || initial.length >= firstBatch) break;
	}
	if (initial.length) batch(initial, prefix + version, retry);
	mutations.observe(root, { subtree: true, childList: true });
	schedule();
	return () => {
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
