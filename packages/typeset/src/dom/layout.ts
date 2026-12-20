import type { Plan } from '../model.ts';

export interface Layout {
	style(element: Element): CSSStyleDeclaration;
	box(element: Element): Pick<DOMRect, 'width' | 'height'>;
	atomWidth(element: Element): number;
	measure(font: string, text: string): number;
	check(
		element: HTMLElement,
		plan: Plan,
		leading: number,
		float?: Element,
		atoms?: readonly Element[],
	): boolean;
}

export function lineRights(
	element: HTMLElement,
	leading: number,
	float?: Element,
	atoms: readonly Element[] = [],
) {
	const range = element.ownerDocument.createRange();
	range.selectNodeContents(element);
	if (float) range.setStartAfter(float);
	// Range 会连同公式的上下标一起返回。按读取时的原子边界分段，只取原子自身的各行外框。
	const rects: DOMRect[] = [];
	function collect(node: Range | Element) {
		for (const rect of node.getClientRects()) if (rect.height) rects.push(rect);
	}
	for (const atom of atoms) {
		range.setEndBefore(atom);
		collect(range);
		collect(atom);
		range.setStartAfter(atom);
	}
	if (atoms.length) range.setEnd(element, element.childNodes.length);
	collect(range);
	const rights: number[] = [];
	let center = -Infinity;
	rects.sort((first, second) => first.top + first.height / 2 - second.top - second.height / 2);
	for (const rect of rects) {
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
		// 接管前行内公式可能已折到下一行，包围盒会把首行左侧的正文也算进去。
		atomWidth: (element) =>
			[...element.getClientRects()].reduce((sum, rect) => sum + rect.width, 0),
		measure(font, text) {
			if (!canvas) return NaN;
			canvas.font = font;
			// 与页面里的 .bt-set 一致，字宽表不含字偶与连字。
			canvas.fontKerning = 'none';
			return canvas.measureText(text).width;
		},
		check: (element, plan, leading, float, atoms) =>
			element.scrollWidth <= element.clientWidth &&
			lineRights(element, leading, float, atoms).length === plan.lines.length,
	};
}
