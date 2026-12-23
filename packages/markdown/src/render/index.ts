/// <reference lib="webworker" />
import type { Element, ElementContent, Root } from 'hast';
import { h } from 'hastscript';
import rehypeStringify from 'rehype-stringify';
import { unified } from 'unified';
import { languageOf } from '../languages.ts';
import { anchors } from './anchors.ts';
import { graphemes, isTag } from './inline.ts';
import { decorateLink, external, images, postcard, siteHostname } from './media.ts';
import { parse, type Slot } from './parse.ts';
import type { Features, Heading, RenderContext, RenderOptions, RenderResult } from './types.ts';
import { createVerbatim } from './verbatim.ts';

export { limits } from './budget.ts';

export type {
	Features,
	Heading,
	MediaInfo,
	PostCard,
	RenderContext,
	RenderOptions,
	RenderResult,
	ResolvedImage,
} from './types.ts';

const writer = unified()
	.use(rehypeStringify, { characterReferences: { useNamedReferences: true } })
	.freeze();
function serialize(tree: Root) {
	const html = writer.stringify(tree).replaceAll('\r', '&#13;');
	// HTML5 会归一化字面的回车，并忽略 pre 开标签后的首个换行。
	if (!html.includes('<pre') || !html.includes('>\n')) return html;
	return html.replace(/<[\w:-]+(?:\s+[\w:-]+(?:="[^"]*")?)*>\n?/g, (tag) =>
		/^<pre[\s>]/.test(tag) && tag.endsWith('\n') ? `${tag}\n` : tag,
	);
}
const blocks = new Set(
	'aside blockquote details div figcaption figure h1 h2 h3 h4 h5 h6 hr li ol p pre section summary table td th tr ul'.split(
		' ',
	),
);
function hasClass(el: Element, name: string) {
	return Array.isArray(el.properties.className) && el.properties.className.includes(name);
}

function sourceLines(parent: Root | Element, inherited?: number) {
	for (const node of parent.children) {
		if (node.type !== 'element') continue;
		const line = node.position?.start.line ?? inherited;
		if (line && (blocks.has(node.tagName) || hasClass(node, 'md-postcard')))
			node.properties.dataLine = line;
		// KaTeX 内部的位置属于生成的公式片段，不能当成文章行号。
		if (!hasClass(node, 'md-math') && !hasClass(node, 'md-math-inline')) sourceLines(node, line);
	}
}

function footnotes(tree: Root) {
	const section = tree.children.find(
		(node) =>
			node.type === 'element' &&
			node.tagName === 'section' &&
			node.properties.dataFootnotes !== undefined,
	);
	if (section?.type !== 'element') return;
	section.properties.className = ['md-footnotes'];
	const ids = new Map<string, string>();
	const list = section.children.find((node) => isTag(node, 'ol'));
	if (isTag(list, 'ol')) {
		for (const li of list.children)
			if (isTag(li, 'li')) ids.set(String(li.properties.id), `fn-${ids.size + 1}`);
	}
	const rewrite = (id: string) => {
		const match = /^(fn|fnref)-(\d+)(-\d+)?$/.exec(id);
		if (!match) return id;
		const to = ids.get(`fn-${match[2]}`);
		return to ? to.replace('fn-', `${match[1]}-`) + (match[3] ?? '') : id;
	};
	return (node: Element) => {
		const props = node.properties;
		if (typeof props.id === 'string')
			props.id = props.id === 'footnote-label' ? 'fn-label' : rewrite(props.id);
		if (props.dataFootnoteRef !== undefined) props.ariaDescribedBy = ['fn-label'];
		if (
			(props.dataFootnoteRef !== undefined || props.dataFootnoteBackref !== undefined) &&
			typeof props.href === 'string'
		)
			props.href = `#${rewrite(props.href.slice(1))}`;
	};
}

function headingText(node: ElementContent, slots: Slot[]): string {
	if (node.type === 'text') return node.value;
	if (
		node.type !== 'element' ||
		['rt', 'rp'].includes(node.tagName) ||
		node.properties.dataFootnoteRef !== undefined
	)
		return '';
	if (node.tagName === 'img') return String(node.properties.alt ?? '');
	if (node.properties.dataSlot !== undefined)
		return slots[Number(node.properties.dataSlot)]?.value ?? '';
	return node.children.map((n) => headingText(n, slots)).join('');
}

export function createRenderer(options: RenderOptions = {}) {
	const verbatim = createVerbatim(options.themes);
	return {
		async render(markdown: string, context: RenderContext = {}): Promise<RenderResult> {
			const { tree, slots, hasFootnotes } = parse(markdown);
			const headings: Heading[] = [];
			const mermaidSources: string[] = [];
			const anchor = anchors();
			const rewriteFootnote = hasFootnotes ? footnotes(tree) : undefined;
			const features: Features = {
				code: false,
				math: false,
				mermaid: false,
				video: false,
				spoiler: false,
				footnotes: !!rewriteFootnote,
				gallery: false,
				table: false,
			};
			const media = images();
			const hostname = siteHostname(context.siteHost);
			const pending: Promise<void>[] = [];
			function decorate(node: Element): Element {
				rewriteFootnote?.(node);
				const { tagName, properties: p } = node;
				if (/^h[1-6]$/.test(tagName) && p.id !== 'fn-label') {
					const label = headingText(node, slots);
					const id = anchor(label);
					p.id = id;
					const depth = Number(tagName.slice(1));
					if (depth === 2 || depth === 3 || depth === 4) headings.push({ depth, id, text: label });
				}
				const slot = slots[Number(p.dataSlot)];
				if (slot) {
					if (slot.type !== 'code') features.math = true;
					else if (languageOf(slot.fence.lang) === 'mermaid') {
						features.mermaid = true;
						mermaidSources.push(slot.value);
					} else features.code = true;
					pending.push(
						verbatim(slot).then((result) => {
							node.tagName = result.tagName;
							node.properties = result.properties;
							node.children = result.children;
						}),
					);
					return node;
				}
				for (const [i, child] of node.children.entries())
					if (child.type === 'element') node.children[i] = decorate(child);
				let result = node;
				switch (tagName) {
					case 'a':
						decorateLink(node, hostname);
						break;
					case 'img':
						media.inline(node, context);
						break;
					case 'p':
						result = media.paragraph(node) ?? postcard(node, context) ?? node;
						if (hasClass(result, 'md-gallery')) features.gallery = true;
						break;
					case 'table':
						features.table = true;
						result = h('div.md-table', { role: 'region', ariaLabel: '表格', tabIndex: 0 }, node);
						break;
					case 'td':
					case 'th':
						if (p.align) {
							p.dataAlign = p.align;
							delete p.align;
						}
						break;
					case 'ul':
					case 'ol':
						if (hasClass(node, 'contains-task-list')) p.className = ['md-tasklist'];
						break;
					case 'li':
						if (hasClass(node, 'task-list-item')) {
							p.className = ['md-task'];
							const first = node.children.find((n) => n.type === 'element');
							const input = isTag(first, 'p') ? first.children[0] : first;
							if (isTag(input, 'input') && input.properties.checked) p.dataChecked = '';
						}
						break;
					case 'details': {
						const summary = node.children.find((n) => isTag(n, 'summary'));
						p.className = ['md-details'];
						node.children = [
							summary ?? h('summary', '展开'),
							h(
								'div.md-details-body',
								node.children.filter((n) => n !== summary),
							),
						];
						break;
					}
					case 'span':
						if (hasClass(node, 'md-spoiler')) features.spoiler = true;
						if (hasClass(node, 'md-literal')) p.style = 'white-space: pre-wrap';
						break;
					case 'figure':
						if (hasClass(node, 'md-video')) {
							features.video = true;
							const link = node.children[0];
							if (isTag(link, 'a'))
								Object.assign(link.properties, { ...external, rel: [...external.rel] });
						}
						break;
				}
				if (result !== node && node.position) result.position = node.position;
				return result;
			}
			for (const [i, child] of tree.children.entries())
				if (child.type === 'element') tree.children[i] = decorate(child);
			await Promise.all(pending);
			if (options.sourceLines) sourceLines(tree);
			await options.transform?.(tree);
			return { html: serialize(tree), headings, features, mermaidSources };
		},
	};
}

/** 摘要里的一段文字；写在列表里的记着是哪个列表的哪一项。 */
interface Piece {
	text: string;
	list?: Element;
	item?: Element;
}

/** 接起来的两段中间放什么：列表各项之间补顿号，没有标点收尾的空一格，有的直接相连。 */
function joint(before: Piece, after: Piece, chinese: boolean) {
	const end = before.text.at(-1) as string;
	const listed = before.list && before.list === after.list && before.item !== after.item;
	if (listed && !/[。！？；：，、…—.!?;:,]/.test(end)) return chinese ? '、' : ', ';
	const full = /(?=\p{P})[\u3000-\u303f\uff01-\uff60]/u;
	if (full.test(end) || full.test(after.text[0] as string)) return '';
	return chinese && /[—‘’“”…]/.test(end) ? '' : ' ';
}

/** 截到 limit 个字以内：后半截里有整句就收在句末，没有就收在停顿处，再没有才从中间截断。 */
function shorten(text: string, limit: number) {
	let count = 0;
	/** 留一个字的位置给省略号。 */
	let end = 0;
	for (const { index } of graphemes.segment(text)) {
		if (count === limit - 1) end = index;
		if (++count > limit) break;
	}
	if (count <= limit) return text;
	const last = (stops: RegExp) => {
		let at = 0;
		for (const { 0: stop, index } of text.matchAll(stops)) {
			if (index + stop.length > end) break;
			at = index + stop.length;
		}
		return at;
	};
	// 西文的标点后面要有空格才算，免得断在小数点或网址里。
	const sentence = last(/[。！？…]+[”’」』）》]*|[.!?]+["”’)]*(?=\s)/g);
	if (sentence * 2 >= end && sentence) return text.slice(0, sentence);
	const pause = last(/[，、；：]|[,;:](?=\s)/g);
	const head = text.slice(0, pause || end);
	// 不把一个西文单词或数字切成两半。
	const split =
		/[\p{Script=Latin}\p{N}]$/u.test(head) && /^[\p{Script=Latin}\p{N}]/u.test(text.slice(end));
	const whole = split ? head.replace(/[\p{Script=Latin}\p{N}'’.-]+$/u, '') : head;
	return `${(whole.trim() || head).replace(/[，、；：,;:\s]+$/, '')}…`;
}

/** 正文开头的文字，不写摘要时用。标题、代码、公式、表格、图片与遮住的字不算。 */
export function excerpt(markdown: string, max: number): string {
	const limit = Math.floor(max);
	if (!(limit > 0)) return '';
	const { tree } = parse(markdown, true);
	const pieces: Piece[] = [];
	let place: Omit<Piece, 'text'> = {};
	let parts: string[] = [];
	function boundary() {
		const text = parts.join('').replace(/\s+/gu, ' ').trim();
		if (text) pieces.push({ text, ...place });
		parts = [];
	}
	function collect(node: ElementContent) {
		if (node.type === 'text') {
			parts.push(node.value);
			return;
		}
		if (node.type !== 'element') return;
		const { tagName, properties } = node;
		if (
			/^h[1-6]$/.test(tagName) ||
			['pre', 'section', 'table', 'img', 'rt', 'rp'].includes(tagName) ||
			properties.dataSlot !== undefined ||
			properties.dataFootnoteRef !== undefined ||
			hasClass(node, 'md-spoiler') ||
			hasClass(node, 'md-video')
		)
			return;
		const separate = blocks.has(tagName) || tagName === 'br' || hasClass(node, 'md-line');
		const outer = place;
		if (separate) boundary();
		if (tagName === 'ul' || tagName === 'ol') place = { list: node };
		else if (tagName === 'li') place = { ...outer, item: node };
		for (const child of node.children) collect(child);
		if (separate) boundary();
		place = outer;
	}
	for (const node of tree.children)
		if (node.type === 'element' || node.type === 'text') collect(node);
	boundary();
	const chinese = pieces.some(({ text }) => /\p{Script=Han}/u.test(text));
	let joined = '';
	for (const [i, piece] of pieces.entries())
		joined += (i ? joint(pieces[i - 1] as Piece, piece, chinese) : '') + piece.text;
	return shorten(joined, limit);
}
