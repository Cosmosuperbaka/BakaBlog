import type { Element, Root } from 'hast';
import { fromHtml } from 'hast-util-from-html';
import { visit } from 'unist-util-visit';
import { expect } from 'vitest';

export function fragment(html: string) {
	return fromHtml(html, { fragment: true });
}
export function elements(root: Root | Element, name?: string) {
	const found: Element[] = [];
	visit(root, 'element', (el) => {
		if (!name || el.tagName === name) found.push(el);
	});
	return found;
}
export function required<T>(value: T | undefined): T {
	if (value === undefined) throw new Error('缺少预期节点');
	return value;
}
export function only(root: Root | Element | undefined, name: string) {
	const found = elements(required(root), name);
	expect(found).toHaveLength(1);
	return found[0] as Element;
}
