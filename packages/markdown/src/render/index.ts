/// <reference lib="webworker" />
import GithubSlugger, { slug } from 'github-slugger';
import type { Element, ElementContent, Root } from 'hast';
import { h } from 'hastscript';
import rehypeStringify from 'rehype-stringify';
import { unified } from 'unified';
import { visit } from 'unist-util-visit';
import { isTag } from './inline.ts';
import { decorateLink, images, postcard } from './media.ts';
import { parse, type Slot } from './parse.ts';
import type { Features, Heading, RenderContext, RenderOptions, RenderResult } from './types.ts';
import { createVerbatim } from './verbatim.ts';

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

const writer = unified().use(rehypeStringify).freeze();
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

function footnotes(tree: Root, slugger: GithubSlugger) {
	let section: Element | undefined;
	visit(tree, 'element', (node) => {
		if (node.tagName === 'section' && node.properties.dataFootnotes !== undefined) {
			section = node;
			return false;
		}
	});
	if (!section) return false;
	section.properties.className = ['md-footnotes'];
	const ids = new Map<string, string>();
	const list = section.children.find((node) => isTag(node, 'ol'));
	if (isTag(list, 'ol')) {
		for (const li of list.children)
			if (isTag(li, 'li')) ids.set(String(li.properties.id), `fn-${ids.size + 1}`);
	}
	visit(tree, 'element', (node) => {
		const props = node.properties;
		const rewrite = (id: string) => {
			const match = /^(fn|fnref)-(\d+)(-\d+)?$/.exec(id);
			if (!match) return id;
			const to = ids.get(`fn-${match[2]}`);
			return to ? to.replace('fn-', `${match[1]}-`) + (match[3] ?? '') : id;
		};
		if (typeof props.id === 'string') {
			props.id = rewrite(props.id);
			slugger.slug(props.id);
		}
		if (
			(props.dataFootnoteRef !== undefined || props.dataFootnoteBackref !== undefined) &&
			typeof props.href === 'string'
		)
			props.href = `#${rewrite(props.href.slice(1))}`;
	});
	return true;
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
			const { tree, slots } = parse(markdown);
			const headings: Heading[] = [];
			const slugger = new GithubSlugger();
			const features: Features = {
				code: false,
				math: false,
				mermaid: false,
				video: false,
				spoiler: false,
				footnotes: footnotes(tree, slugger),
				gallery: false,
				table: false,
			};
			const media = images();
			const pending: Promise<void>[] = [];
			function decorate(node: Element): Element {
				const { tagName, properties: p } = node;
				if (/^h[1-6]$/.test(tagName) && p.id !== 'footnote-label') {
					const label = headingText(node, slots);
					const id = slugger.slug(slug(label) || 'section');
					p.id = id;
					const depth = Number(tagName.slice(1));
					if (depth === 2 || depth === 3 || depth === 4) headings.push({ depth, id, text: label });
				}
				const slot = slots[Number(p.dataSlot)];
				if (slot) {
					if (slot.type !== 'code') features.math = true;
					else if (slot.lang?.toLowerCase() === 'mermaid') features.mermaid = true;
					else features.code = true;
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
						decorateLink(node, context);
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
						break;
					case 'figure':
						if (hasClass(node, 'md-video')) features.video = true;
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
			return { html: writer.stringify(tree), headings, features };
		},
	};
}

export function excerpt(markdown: string, max: number): string {
	const limit = Math.floor(max);
	if (!(limit > 0)) return '';
	const { tree } = parse(markdown);
	const parts: string[] = [];
	function collect(node: ElementContent) {
		if (node.type === 'text') {
			parts.push(node.value);
			return;
		}
		if (node.type !== 'element') return;
		const { tagName, properties } = node;
		if (
			/^h[1-6]$/.test(tagName) ||
			['section', 'table', 'img', 'rt', 'rp'].includes(tagName) ||
			properties.dataSlot !== undefined ||
			properties.dataFootnoteRef !== undefined ||
			hasClass(node, 'md-spoiler') ||
			hasClass(node, 'md-video')
		)
			return;
		const separate = blocks.has(tagName) || tagName === 'br' || hasClass(node, 'md-line');
		if (separate) parts.push(' ');
		for (const child of node.children) collect(child);
		if (separate) parts.push(' ');
	}
	for (const node of tree.children)
		if (node.type === 'element' || node.type === 'text') collect(node);
	const chars = Array.from(parts.join('').replace(/\s+/gu, ' ').trim());
	if (chars.length <= limit) return chars.join('');
	const prefix = chars
		.slice(0, limit - 1)
		.join('')
		.trimEnd();
	let end = prefix.length;
	for (let i = end - 1; i >= 0; i--) {
		if (/[。！？；，、.!?;,]/.test(prefix.charAt(i))) {
			end = i + 1;
			break;
		}
	}
	return `${prefix.slice(0, end)}…`;
}
