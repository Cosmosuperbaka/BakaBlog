/**
 * 文章页要的视图：正文的页面级装饰。都是纯函数。
 * 渲染器只给标题 id、只出文末注释；首字、锚点、网址折行与边注由页面补上（约定见 prose.css 开头）。
 */
import type { Channel } from '@bakablog/contract';
import { fromHtml } from 'hast-util-from-html';
import { toHtml } from 'hast-util-to-html';
import type { SiteData } from './views.ts';

export type PostView = ReturnType<SiteData['post']>;

// 站点没有直接依赖 hast 的类型包，从解析器的返回值推出节点类型。
type Root = ReturnType<typeof fromHtml>;
type RootContent = Root['children'][number];
type Element = Extract<RootContent, { type: 'element' }>;
type ElementContent = Element['children'][number];

const graphemes = new Intl.Segmenter('zh', { granularity: 'grapheme' });
const isElement = (node: RootContent | ElementContent | undefined): node is Element =>
	node?.type === 'element';
const classes = (node: Element) =>
	Array.isArray(node.properties.className) ? node.properties.className.map(String) : [];

function element(tagName: string, properties: Element['properties'], children: ElementContent[]) {
	return { type: 'element', tagName, properties, children } satisfies Element;
}

function walk(parent: Root | Element, visit: (node: Element) => void) {
	for (const node of parent.children) {
		if (!isElement(node)) continue;
		visit(node);
		walk(node, visit);
	}
}

function anchors(tree: Root) {
	for (const node of tree.children) {
		if (!isElement(node) || !/^h[234]$/u.test(node.tagName)) continue;
		const { id } = node.properties;
		if (typeof id !== 'string' || id === 'fn-label') continue;
		// 锚点的「#」是装饰，摘要里不该出现。
		node.children.push(
			element(
				'a',
				{ className: ['md-anchor'], href: `#${id}`, ariaLabel: '本节链接', dataPagefindIgnore: '' },
				[{ type: 'text', value: '#' }],
			),
		);
	}
}

/** 公式只索引可见的那份，图表的零散文字与回退源码都不进摘要。 */
function searchExclusions(tree: Root) {
	walk(tree, (node) => {
		const names = classes(node);
		if (names.includes('katex-mathml') || names.includes('md-mermaid'))
			node.properties.dataPagefindIgnore = '';
	});
}

function urls(tree: Root) {
	walk(tree, (node) => {
		const [only] = node.children;
		if (
			node.tagName === 'a' &&
			node.children.length === 1 &&
			only?.type === 'text' &&
			only.value === node.properties.href
		)
			node.properties.className = [...classes(node), 'md-url'];
	});
}

/** 第一段的首字包进金笺；开头是引号、括号时连同后一个字。第一块不是以汉字开头的段落就不做。 */
function dropcap(tree: Root) {
	const first = tree.children.find(isElement);
	const text = first?.children[0];
	if (first?.tagName !== 'p' || text?.type !== 'text') return;
	const parts = [...graphemes.segment(text.value)].map((part) => part.segment);
	const count = /^[「『“‘（《]/u.test(parts[0] ?? '') ? 2 : 1;
	const head = parts.slice(0, count).join('');
	if (!/\p{Script=Han}/u.test(head)) return;
	text.value = parts.slice(count).join('');
	first.children.unshift(
		element('span', { className: ['md-dropcap'] }, [{ type: 'text', value: head }]),
	);
}

/**
 * 边注：把每条注释复制一份，放在引用它的那一块之前；宽屏上浮到版心右侧的页边，窄屏上隐藏，
 * 由文末注释承担。边注对读屏隐藏，读屏仍从文末注释读到同样的内容。
 */
function sidenotes(tree: Root) {
	const section = tree.children.find(
		(node): node is Element => isElement(node) && classes(node).includes('md-footnotes'),
	);
	if (!section) return 0;
	const items = new Map<string, Element>();
	walk(section, (node) => {
		if (node.tagName === 'li' && typeof node.properties.id === 'string')
			items.set(node.properties.id, node);
	});
	const placed = new Set<string>();
	const inserts: { before: Element; note: Element }[] = [];
	for (const block of tree.children) {
		if (!isElement(block) || block === section) continue;
		walk(block, (node) => {
			if (node.properties.dataFootnoteRef === undefined) return;
			const target = String(node.properties.href ?? '').slice(1);
			const item = items.get(target);
			if (!item || placed.has(target)) return;
			placed.add(target);
			const number = /\d+$/u.exec(target)?.[0] ?? '';
			const body = structuredClone(item.children).filter(
				(child) => isElement(child) || (child.type === 'text' && child.value.trim()),
			);
			walk({ type: 'root', children: body }, (child) => {
				child.children = child.children.filter(
					(inner) => !isElement(inner) || inner.properties.dataFootnoteBackref === undefined,
				);
				delete child.properties.id;
				// 边注对读屏隐藏，里面的链接仍能点，但不进键盘顺序；键盘读者走文末注释。
				if (child.tagName === 'a') child.properties.tabIndex = -1;
			});
			const note = element(
				'aside',
				{
					className: ['ui-sidenote'],
					dataNote: target,
					ariaHidden: 'true',
					dataPagefindIgnore: '',
				},
				[
					element('span', { className: ['ui-sidenote-mark'] }, [{ type: 'text', value: number }]),
					...body,
				],
			);
			inserts.push({ before: block, note });
		});
	}
	for (const { before, note } of inserts)
		tree.children.splice(tree.children.indexOf(before), 0, note);
	return inserts.length;
}

export function decorateBody(html: string, channel: Channel) {
	const tree = fromHtml(html, { fragment: true });
	if (channel === 'life') dropcap(tree);
	anchors(tree);
	searchExclusions(tree);
	urls(tree);
	const notes = sidenotes(tree);
	return { html: toHtml(tree), notes };
}
