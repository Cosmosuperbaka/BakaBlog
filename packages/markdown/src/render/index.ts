/// <reference lib="webworker" />
import GithubSlugger, { slug } from 'github-slugger';
import type { Element, ElementContent, Root } from 'hast';
import { h } from 'hastscript';
import rehypeStringify from 'rehype-stringify';
import { unified } from 'unified';
import { cjkBoundary, graphemes, isTag } from './inline.ts';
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
			const slugger = new GithubSlugger();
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
					const base = slug(label) || 'section';
					let id = slugger.slug(base);
					if (/^(?:ui|fn|fnref)-/.test(id)) id = slugger.slug(`section-${id}`);
					p.id = id;
					const depth = Number(tagName.slice(1));
					if (depth === 2 || depth === 3 || depth === 4) headings.push({ depth, id, text: label });
				}
				const slot = slots[Number(p.dataSlot)];
				if (slot) {
					if (slot.type !== 'code') features.math = true;
					else if (slot.lang?.toLowerCase() === 'mermaid') {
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

export function excerpt(markdown: string, max: number): string {
	const limit = Math.floor(max);
	if (!(limit > 0)) return '';
	const { tree } = parse(markdown, true);
	const blocksText: string[] = [];
	let parts: string[] = [];
	function boundary() {
		const value = parts.join('').replace(/\s+/gu, ' ').trim();
		if (value) blocksText.push(value);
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
		if (separate) boundary();
		for (const child of node.children) collect(child);
		if (separate) boundary();
	}
	for (const node of tree.children)
		if (node.type === 'element' || node.type === 'text') collect(node);
	boundary();
	let previousCjk = false;
	const joined = blocksText
		.map((value, i) => {
			const segments = graphemes.segment(value);
			const space = i > 0 && !previousCjk && !cjkBoundary(segments.containing(0)?.segment, false);
			previousCjk = cjkBoundary(segments.containing(value.length - 1)?.segment, false);
			return space ? ` ${value}` : value;
		})
		.join('');
	let count = 0;
	let cut = 0;
	let lastStop = 0;
	for (const { index, segment } of graphemes.segment(joined)) {
		if (count === limit - 1) cut = index;
		if (count === limit) {
			const prefix = joined.slice(0, lastStop || cut).trimEnd();
			return prefix.endsWith('…') ? prefix : `${prefix}…`;
		}
		if (++count < limit && /^[…。！？；，、.!?;,]/u.test(segment))
			lastStop = index + segment.length;
	}
	return joined;
}
