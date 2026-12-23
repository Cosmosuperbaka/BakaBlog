import type { Attachment } from 'svelte/attachments';
import type { Coords } from '../types.ts';

/** 与窗口边缘至少留这么宽。 */
const edge = 8;
const clamp = (value: number, low: number, high: number) => Math.max(low, Math.min(value, high));

/**
 * 贴着正文里某一处的浮层：滚动、改窗口大小、弹出软键盘时跟着走，不出可见范围。
 * 默认在下面，下面放不下而上面放得下才翻上去；翻过去以后浮层变矮也留在那一边，不来回跳。
 * 那一处不在页面上了（at 给 null）就停在原地。
 */
export function float(at: () => Coords | null, gap: number): Attachment<HTMLElement> {
	let above = false;
	return (node) => {
		const place = () => {
			const spot = at();
			if (!spot) return;
			const view = window.visualViewport;
			const start = view?.offsetLeft ?? 0;
			const top = (view?.offsetTop ?? 0) + edge;
			const bottom = top - edge * 2 + (view?.height ?? window.innerHeight);
			const { offsetWidth: width, offsetHeight: height } = node;
			const below = spot.bottom + gap + height <= bottom;
			const over = spot.top - gap - height >= top;
			if (above ? !over && below : !below && over) above = !above;
			const y = above ? spot.top - gap - height : spot.bottom + gap;
			const right = start + (view?.width ?? window.innerWidth) - edge;
			node.style.left = `${clamp(spot.left, start + edge, right - width)}px`;
			node.style.top = `${clamp(y, top, bottom - height)}px`;
		};
		place();
		// 滚动不冒泡，捕获阶段才收得到里层滚动框的；正文变高（图片到了、插了占位）时位置也会变。
		const size = new ResizeObserver(place);
		size.observe(node);
		size.observe(document.body);
		const stop = new AbortController();
		const { signal } = stop;
		window.addEventListener('scroll', place, { capture: true, passive: true, signal });
		window.addEventListener('resize', place, { signal });
		window.visualViewport?.addEventListener('scroll', place, { signal });
		window.visualViewport?.addEventListener('resize', place, { signal });
		return () => {
			size.disconnect();
			stop.abort();
		};
	};
}
