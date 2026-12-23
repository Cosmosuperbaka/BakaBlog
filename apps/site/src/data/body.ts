/**
 * 正文的页面级装饰，都是纯函数。渲染器只给标题 id、只出文末注释；
 * 首字、终止符、锚点、复制按钮与折行信息由页面补上（约定见 prose.css 开头）。
 */
import { phrases } from '@bakablog/typeset';
import { fromHtml } from 'hast-util-from-html';
import { toHtml } from 'hast-util-to-html';
import { hyphenated } from './words.ts';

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

const short =
	/^(?:h[234]|figcaption|summary)$|^md-(?:pull|callout-title|postcard-title|postcard-summary)$/u;
/** 不拆成词、也不断词的元素。 */
const verbatim =
	/^(?:a\.md-url|code|pre|kbd|samp|svg|math)$|^\.(?:md-math|md-math-inline|md-mermaid)$/u;
const matches = (node: Element, pattern: RegExp) =>
	[
		node.tagName,
		...classes(node).flatMap((name) => [name, `.${name}`, `${node.tagName}.${name}`]),
	].some((name) => pattern.test(name));

/** 标题、图注这类短文字由浏览器均衡折行，先在词与词之间放好折行点。 */
function phrase(tree: Root) {
	function split(node: Element) {
		node.children = node.children.flatMap((child): ElementContent[] => {
			if (child.type === 'text')
				return phrases(child.value).flatMap((value, i) => [
					...(i ? [element('wbr', {}, [])] : []),
					{ type: 'text', value },
				]);
			if (child.type === 'element' && !matches(child, verbatim)) split(child);
			return [child];
		});
	}
	walk(tree, (node) => {
		if (!matches(node, short) || node.properties.dataPhrases !== undefined) return;
		node.properties.dataPhrases = '';
		split(node);
	});
}

const block = /^(?:p|ul|ol|pre|blockquote|figure|table|div|details)$/u;
/** 紧凑列表里带子列表的项，自己的文字没有包起来，排版引擎接管不了：单独包一段。 */
function tight(tree: Root) {
	walk(tree, (node) => {
		if (node.tagName !== 'li') return;
		const end = node.children.findIndex((child) => isElement(child) && block.test(child.tagName));
		if (end <= 0) return;
		const line = node.children.slice(0, end);
		if (line.every((child) => child.type === 'text' && !child.value.trim())) return;
		node.children.splice(0, end, element('p', { className: ['md-tight'] }, line));
	});
}

/** 正文里长西文词的断词点。 */
function hyphens(tree: Root) {
	let text = '';
	function collect(node: Root | Element) {
		for (const child of node.children) {
			if (child.type === 'text') text += child.value;
			else if (isElement(child) && !matches(child, verbatim)) collect(child);
			else text += ' ';
		}
		if (node.type === 'element' && block.test(node.tagName)) text += '\n';
	}
	collect(tree);
	return hyphenated(text);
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
	tight(tree);
	phrase(tree);
	return { html: toHtml(tree), hyphens: hyphens(tree) };
}

export function decoratePost(html: string) {
	const tree = fromHtml(html, { fragment: true });
	dropcap(tree);
	endmark(tree);
	return decorate(tree);
}

export interface AboutSection {
	id: string;
	title: string;
	html: string;
	hyphens: string;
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
			return { id, title, ...decorate({ type: 'root', children: blocks }) };
		}),
	};
}
