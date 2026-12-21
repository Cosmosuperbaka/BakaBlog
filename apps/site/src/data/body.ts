/**
 * 正文的页面级装饰，都是纯函数。渲染器只给标题 id、只出文末注释；
 * 首字、终止符、锚点、复制按钮与网址折行由页面补上（约定见 prose.css 开头）。
 */
import { fromHtml } from 'hast-util-from-html';
import { toHtml } from 'hast-util-to-html';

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

function textOf(node: Element): string {
	return node.children
		.map((child) =>
			child.type === 'text' ? child.value : child.type === 'element' ? textOf(child) : '',
		)
		.join('');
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

/** 第一段的首字下沉；开头是引号、括号时连同后一个字。第一块不是以汉字开头的段落就不做。 */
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

/** 正文最后一块是段落时，在句末补一个朱红的方块。 */
function endmark(tree: Root) {
	const last = tree.children.findLast(
		(node): node is Element => isElement(node) && !classes(node).includes('md-footnotes'),
	);
	if (last?.tagName !== 'p') return;
	last.children.push(
		element('span', { className: ['md-end'], ariaHidden: 'true', dataPagefindIgnore: '' }, [
			{ type: 'text', value: ' ■' },
		]),
	);
}

const copyButton =
	'<button type="button" class="md-copy" data-copy data-done="已复制" data-failed="没能复制" data-needs-js data-pagefind-ignore><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="9" y="9" width="12" height="12" rx="1"/><path d="M5 15V4a1 1 0 0 1 1-1h11"/><path class="md-tick" pathLength="1" d="m5 12.5 4.5 4.5L19 7.5"/></svg><span aria-live="polite">复制</span></button>';

function copyButtons(tree: Root) {
	walk(tree, (node) => {
		if (!classes(node).includes('md-code-head')) return;
		node.children.push(...(fromHtml(copyButton, { fragment: true }).children as ElementContent[]));
	});
}

function decorate(tree: Root) {
	anchors(tree);
	searchExclusions(tree);
	copyButtons(tree);
	urls(tree);
}

export function decoratePost(html: string) {
	const tree = fromHtml(html, { fragment: true });
	dropcap(tree);
	endmark(tree);
	decorate(tree);
	return toHtml(tree);
}

export interface AboutSection {
	id: string;
	title: string;
	html: string;
}

/**
 * 关于页把正文按二级标题拆成左题右文的几节：开头的引文单独排成大字，
 * 第一个二级标题之前的其余内容归入没有标题的一节。
 */
export function splitAbout(html: string) {
	const tree = fromHtml(html, { fragment: true });
	const blocks = tree.children.filter(isElement);
	const lead = blocks[0]?.tagName === 'blockquote' ? blocks.shift() : undefined;
	const sections: { id: string; title: string; blocks: Element[] }[] = [];
	for (const block of blocks) {
		if (block.tagName === 'h2')
			sections.push({ id: String(block.properties.id ?? ''), title: textOf(block), blocks: [] });
		else {
			if (sections.length === 0) sections.push({ id: '', title: '', blocks: [] });
			sections.at(-1)?.blocks.push(block);
		}
	}
	return {
		lead: lead ? textOf(lead).trim() : '',
		sections: sections.map(({ id, title, blocks }): AboutSection => {
			const part: Root = { type: 'root', children: blocks };
			decorate(part);
			return { id, title, html: toHtml(part) };
		}),
	};
}
