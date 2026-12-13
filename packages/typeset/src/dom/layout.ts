import type { Plan } from '../model.ts';

export interface Layout {
	style(element: Element): CSSStyleDeclaration;
	box(element: Element): Pick<DOMRect, 'width' | 'height'>;
	measure(font: string, text: string): number;
	check(element: HTMLElement, plan: Plan, leading: number, float?: Element): boolean;
}

export function lineRights(element: HTMLElement, leading: number, float?: Element) {
	const range = element.ownerDocument.createRange();
	range.selectNodeContents(element);
	if (float) range.setStartAfter(float);
	const rights: number[] = [];
	let center = -Infinity;
	const rects = [...range.getClientRects()].sort(
		(first, second) => first.top + first.height / 2 - second.top - second.height / 2,
	);
	for (const rect of rects) {
		if (!rect.height) continue;
		const middle = rect.top + rect.height / 2;
		if (middle > center + leading * 0.55) {
			center = middle;
			rights.push(rect.right);
		} else {
			const last = rights.length - 1;
			rights[last] = Math.max(rights[last] ?? 0, rect.right);
		}
	}
	return rights;
}

export function browserLayout(): Layout {
	const canvas = document.createElement('canvas').getContext('2d');
	return {
		style: (element) => getComputedStyle(element),
		box: (element) => element.getBoundingClientRect(),
		measure(font, text) {
			if (!canvas) return NaN;
			canvas.font = font;
			return canvas.measureText(text).width;
		},
		check: (element, plan, leading, float) =>
			element.scrollWidth <= element.clientWidth &&
			lineRights(element, leading, float).length === plan.lines.length,
	};
}
