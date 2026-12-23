import { type MarkSpec, type NodeSpec, Schema } from 'prosemirror-model';

/**
 * 可视编辑的文档结构。只收能在两种写法间无损往返的那部分 Markdown：
 * 表格、公式、脚注、指令等其余写法一律放进「原文块」或「原文片段」，照原样保存，不丢字。
 */
export const calloutKinds = ['note', 'tip', 'important', 'warning', 'caution'] as const;
export type CalloutKind = (typeof calloutKinds)[number];
export const calloutNames: Record<CalloutKind, string> = {
	note: '说明',
	tip: '技巧',
	important: '要点',
	warning: '注意',
	caution: '危险',
};

// 同一编辑器里复制粘贴要经过一遍 HTML，各节点的属性都写在标签上带过去。
const loose = (tight: boolean) => (tight ? {} : { 'data-loose': '' });
const tightness = (dom: HTMLElement) => ({ tight: !dom.hasAttribute('data-loose') });

const nodes = {
	doc: { content: 'block+' },
	paragraph: {
		group: 'block',
		content: 'inline*',
		parseDOM: [{ tag: 'p' }],
		toDOM: () => ['p', 0],
	},
	heading: {
		group: 'block',
		content: 'inline*',
		attrs: { level: { default: 2, validate: 'number' } },
		defining: true,
		parseDOM: [1, 2, 3, 4, 5, 6].map((level) => ({ tag: `h${level}`, attrs: { level } })),
		toDOM: (node) => [`h${node.attrs.level}`, 0],
	},
	blockquote: {
		group: 'block',
		content: 'block+',
		defining: true,
		parseDOM: [{ tag: 'blockquote' }],
		toDOM: () => ['blockquote', 0],
	},
	callout: {
		group: 'block',
		content: 'block+',
		defining: true,
		attrs: {
			kind: { default: 'note', validate: 'string' },
			title: { default: '', validate: 'string' },
		},
		parseDOM: [
			{
				tag: 'aside.md-callout',
				getAttrs: (dom) => {
					const kind = dom.getAttribute('data-kind') as CalloutKind;
					return {
						kind: calloutKinds.includes(kind) ? kind : 'note',
						title: dom.getAttribute('data-title') ?? '',
					};
				},
				contentElement: '.md-callout-body',
			},
		],
		toDOM: (node) => [
			'aside',
			{ class: 'md-callout', 'data-kind': node.attrs.kind, 'data-title': node.attrs.title },
			['div', { class: 'md-callout-body' }, 0],
		],
	},
	bullet_list: {
		group: 'block',
		content: 'list_item+',
		attrs: { tight: { default: true, validate: 'boolean' } },
		parseDOM: [{ tag: 'ul', getAttrs: tightness }],
		toDOM: (node) => ['ul', loose(node.attrs.tight), 0],
	},
	ordered_list: {
		group: 'block',
		content: 'list_item+',
		attrs: {
			start: { default: 1, validate: 'number' },
			tight: { default: true, validate: 'boolean' },
		},
		parseDOM: [
			{
				tag: 'ol',
				getAttrs: (dom) => ({
					start: Number(dom.getAttribute('start') ?? 1) || 1,
					...tightness(dom),
				}),
			},
		],
		toDOM: (node) => [
			'ol',
			{
				...(node.attrs.start === 1 ? {} : { start: node.attrs.start }),
				...loose(node.attrs.tight),
			},
			0,
		],
	},
	list_item: {
		content: 'paragraph block*',
		defining: true,
		attrs: { checked: { default: null } },
		parseDOM: [
			{
				tag: 'li',
				getAttrs: (dom) => ({
					checked: dom.classList.contains('md-task') ? dom.hasAttribute('data-checked') : null,
				}),
			},
		],
		toDOM: (node) =>
			node.attrs.checked === null
				? ['li', 0]
				: ['li', { class: 'md-task', ...(node.attrs.checked && { 'data-checked': '' }) }, 0],
	},
	code_block: {
		group: 'block',
		content: 'text*',
		marks: '',
		code: true,
		defining: true,
		attrs: {
			lang: { default: '', validate: 'string' },
			title: { default: '', validate: 'string' },
		},
		parseDOM: [
			{
				tag: 'pre',
				preserveWhitespace: 'full',
				getAttrs: (dom) => ({
					lang: /^[^\s{`]+/.exec(dom.getAttribute('data-lang') ?? '')?.[0] ?? '',
					title: dom.getAttribute('data-title') ?? '',
				}),
			},
		],
		toDOM: (node) => [
			'pre',
			{ 'data-lang': node.attrs.lang || null, 'data-title': node.attrs.title || null },
			['code', 0],
		],
	},
	figure: {
		group: 'block',
		atom: true,
		draggable: true,
		attrs: {
			src: { validate: 'string' },
			alt: { default: '', validate: 'string' },
			title: { default: '', validate: 'string' },
		},
		parseDOM: [
			{
				tag: 'img[src]',
				getAttrs: (dom) => ({
					src: dom.getAttribute('src') ?? '',
					alt: dom.getAttribute('alt') ?? '',
					title: dom.getAttribute('title') ?? '',
				}),
			},
		],
		toDOM: (node) => [
			'img',
			{ src: node.attrs.src, alt: node.attrs.alt, title: node.attrs.title || null },
		],
	},
	rule: {
		group: 'block',
		parseDOM: [{ tag: 'hr' }],
		toDOM: () => ['hr'],
	},
	/** 原文块：可视模式不认识的写法，按 Markdown 原文显示与编辑。 */
	raw: {
		group: 'block',
		content: 'text*',
		marks: '',
		code: true,
		defining: true,
		parseDOM: [{ tag: 'pre.md-raw', priority: 60, preserveWhitespace: 'full' }],
		toDOM: () => ['pre', { class: 'md-raw' }, ['code', 0]],
	},
	text: { group: 'inline' },
	hard_break: {
		inline: true,
		group: 'inline',
		selectable: false,
		parseDOM: [{ tag: 'br' }],
		toDOM: () => ['br'],
	},
	/** 原文片段：脚注引用、行内公式、高亮分隔符等行内写法，整体作为一个不可拆的小块。 */
	raw_inline: {
		inline: true,
		group: 'inline',
		atom: true,
		attrs: { text: { validate: 'string' } },
		parseDOM: [
			{
				tag: 'code.md-raw-inline',
				priority: 60,
				getAttrs: (dom) => ({ text: dom.textContent ?? '' }),
			},
		],
		toDOM: (node) => ['code', { class: 'md-raw-inline' }, node.attrs.text],
	},
} satisfies Record<string, NodeSpec>;

// 次序就是嵌套次序：链接在最外，行内代码在最内。
const marks = {
	link: {
		attrs: { href: { validate: 'string' }, title: { default: '', validate: 'string' } },
		inclusive: false,
		parseDOM: [
			{
				tag: 'a[href]',
				getAttrs: (dom) => ({
					href: dom.getAttribute('href') ?? '',
					title: dom.getAttribute('title') ?? '',
				}),
			},
		],
		toDOM: (mark) => ['a', { href: mark.attrs.href, title: mark.attrs.title || null }, 0],
	},
	strong: {
		parseDOM: [{ tag: 'strong' }, { tag: 'b' }],
		toDOM: () => ['strong', 0],
	},
	em: {
		parseDOM: [{ tag: 'em' }, { tag: 'i' }],
		toDOM: () => ['em', 0],
	},
	strike: {
		parseDOM: [{ tag: 's' }, { tag: 'del' }],
		toDOM: () => ['s', 0],
	},
	code: {
		parseDOM: [{ tag: 'code' }],
		toDOM: () => ['code', 0],
	},
} satisfies Record<string, MarkSpec>;

export const schema = new Schema<keyof typeof nodes, keyof typeof marks>({ nodes, marks });
