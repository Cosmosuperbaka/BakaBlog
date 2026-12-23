import type { fromHtml } from 'hast-util-from-html';

// 站点没有直接依赖 hast 的类型包，从解析器的返回值推出节点类型。
export type Root = ReturnType<typeof fromHtml>;
type RootContent = Root['children'][number];
export type Element = Extract<RootContent, { type: 'element' }>;
export type ElementContent = Element['children'][number];

export const isElement = (node: RootContent | ElementContent | undefined): node is Element =>
	node?.type === 'element';

export const classes = (node: Element) =>
	Array.isArray(node.properties.className) ? node.properties.className.map(String) : [];

export function element(
	tagName: string,
	properties: Element['properties'],
	children: ElementContent[],
) {
	return { type: 'element', tagName, properties, children } satisfies Element;
}
