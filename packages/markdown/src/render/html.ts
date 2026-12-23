import type { Root } from 'hast';
import type { Nodes } from 'mdast';
import rehypeRaw from 'rehype-raw';
import rehypeSanitize, { type Options } from 'rehype-sanitize';
import { VFile } from 'vfile';

const rawTags = ['kbd', 'sub', 'sup', 'abbr', 'mark', 'del', 'ins', 'br', 'details', 'summary'];
const allowed = new Set(rawTags);
/** 能套住后面内容的标签，第一组是结束标签的斜杠。 */
export const nestedTag = new RegExp(
	`<(/?)(?:${rawTags.filter((tag) => tag !== 'br').join('|')})(?=[\\s/>])`,
	'gi',
);
const validTag =
	/^<\/?[a-z][\w:-]*(?:[\t\n\f\r ]+[^\s"'<>/=\p{Cc}]+(?:[\t\n\f\r ]*=[\t\n\f\r ]*(?:"[^"]*"|'[^']*'|[^\s"'=<>\x60]+))?)*[\t\n\f\r ]*\/?>$/iu;
const escapeText = (value: string) =>
	value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');

/** 这一段 HTML 是不是写在文字中间。折叠块的标签只能单独成块。 */
export const inlineHtml = (parent: Nodes | undefined) =>
	!!parent &&
	!['root', 'blockquote', 'listItem', 'containerDirective', 'footnoteDefinition'].includes(
		parent.type,
	);

// 按完整标签取词，属性引号内的尖括号也属于这个标签。无法识别的尖括号按文字处理。
const tokens =
	/<!--[\s\S]*?(?:-->|$)|<\/?([a-zA-Z][\w:-]*)(?=[\t\n\f\r />])(?:[^<>"']|"[^"]*"|'[^']*')*>|</g;
export const isAllowedTag = (name: string) => allowed.has(name.toLowerCase());
const accepts = (tag: string, name: string, inline: boolean) =>
	isAllowedTag(name) && !(inline && /^(?:details|summary)$/i.test(name)) && validTag.test(tag);

export function filterRaw(value: string, inline: boolean) {
	return value.replace(tokens, (tag: string, name?: string) => {
		if (tag.startsWith('<!--')) return '';
		return name && accepts(tag, name, inline) ? tag : escapeText(tag);
	});
}

/** 会按原文显示的标签；结束标签跟着开头的那个，不另算。 */
export function* rejectedTags(value: string, inline: boolean) {
	for (const { 0: tag, 1: name, index } of value.matchAll(tokens))
		if (name && !tag.startsWith('</') && !accepts(tag, name, inline))
			yield { name: name.toLowerCase(), index };
}

const linkAttributes: NonNullable<Options['attributes']>[string] = [
	'href',
	'title',
	'ariaLabel',
	'ariaDescribedBy',
	'dataFootnoteBackref',
	'dataFootnoteRef',
	['id', /^fnref-/],
];

const schema: Options = {
	tagNames: [
		...rawTags,
		'a',
		'aside',
		'blockquote',
		'code',
		'div',
		'em',
		'figure',
		'figcaption',
		'h1',
		'h2',
		'h3',
		'h4',
		'h5',
		'h6',
		'hr',
		'img',
		'input',
		'li',
		'ol',
		'p',
		'pre',
		'md-link',
		'rp',
		'rt',
		'ruby',
		'section',
		'span',
		'strong',
		'table',
		'tbody',
		'td',
		'th',
		'thead',
		'tr',
		'ul',
	],
	attributes: {
		abbr: ['title'],
		details: ['open'],
		a: linkAttributes,
		'md-link': linkAttributes,
		h2: [['id', 'footnote-label']],
		li: [
			['id', /^fn-/],
			['className', 'task-list-item'],
		],
		ol: ['start', ['className', 'contains-task-list']],
		ul: [['className', 'contains-task-list']],
		input: [
			['type', 'checkbox'],
			['disabled', true],
			['checked', true],
		],
		section: ['dataFootnotes'],
		img: ['src', 'alt', 'title'],
		td: [['align', 'left', 'center', 'right']],
		th: [['align', 'left', 'center', 'right']],
		aside: [['className', 'md-callout'], 'dataKind'],
		blockquote: [['className', 'md-pull']],
		figure: [['className', 'md-video', 'md-quote'], 'dataProvider', 'dataId'],
		span: [['className', 'md-line', 'md-spoiler', 'md-literal'], ['tabIndex', 0], 'dataSlot'],
		div: [['className', 'md-callout-body', 'md-poem'], 'dataSlot'],
		p: [['className', 'md-callout-title']],
		pre: [
			['className', 'md-plain'],
			['dataReason', 'table'],
		],
	},
	clobber: [],
	protocols: { href: ['http', 'https', 'mailto'], src: ['http', 'https'] },
	required: { input: { type: 'checkbox', disabled: true } },
};

const parseRaw = rehypeRaw();
const sanitize = rehypeSanitize(schema);

export function clean(tree: Root, hasRaw: boolean, file: VFile) {
	return sanitize(hasRaw ? parseRaw(tree, file) : tree);
}

export function parseFragment(html: string) {
	return parseRaw({ type: 'root', children: [{ type: 'raw', value: html }] }, new VFile()).children;
}
