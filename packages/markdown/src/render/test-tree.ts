import type { Element, Nodes, Root } from 'hast';
import { fromHtml } from 'hast-util-from-html';
import { visit } from 'unist-util-visit';
import { expect } from 'vitest';
import { createRenderer, type RenderContext, type RenderOptions } from './index.ts';

// DOM 属性没有数字类型，相邻文本在 HTML5 解析时会合成同一个文本节点。
export function shape(node: Nodes): unknown {
	if (node.type === 'text') return node.value;
	if (node.type !== 'element' && node.type !== 'root')
		throw new Error(`正文含有 ${node.type} 节点`);
	const children: unknown[] = [];
	for (const child of node.children) {
		const value = shape(child);
		if (value === '') continue;
		if (typeof value === 'string' && typeof children.at(-1) === 'string')
			children[children.length - 1] += value;
		else children.push(value);
	}
	if (node.type === 'root') return children;
	const props = Object.fromEntries(
		Object.entries(node.properties)
			.filter(([, value]) => value != null && value !== false)
			.map(([key, value]) => [
				key,
				value === true ? '' : Array.isArray(value) ? value.join(' ') : String(value),
			]),
	);
	return [node.tagName, props, children];
}

export function checkedRenderer(options: RenderOptions = {}) {
	let expected: unknown;
	const renderer = createRenderer({
		...options,
		async transform(tree) {
			await options.transform?.(tree);
			expected = shape(tree);
		},
	});
	return {
		async render(md: string, context?: RenderContext) {
			const result = await renderer.render(md, context);
			const tree = fragment(result.html);
			expect(shape(tree)).toEqual(expected);
			const ids = elements(tree)
				.map((el) => el.properties.id)
				.filter((id) => id !== undefined);
			expect(new Set(ids).size).toBe(ids.length);
			return result;
		},
	};
}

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
