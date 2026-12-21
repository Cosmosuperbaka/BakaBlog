import { parseSource } from '@bakablog/markdown/source';
import type { BlockContent, Blockquote, List, ListItem, Nodes, PhrasingContent, Root } from 'mdast';
import type { Mark, Node } from 'prosemirror-model';
import { type CalloutKind, schema } from './schema.ts';

/**
 * Markdown 与可视文档的互转。
 *
 * 读进来时，每个顶层块记下自己的原文与它前面的空白；写回时，没改动过的块（ProseMirror 的节点不可变，
 * 没改动就仍是同一个对象）直接用原文，只有改过的块才重新生成 Markdown。所以只切换一下模式、
 * 或者只改了一段，其余的写法、空行与缩进都不会变。
 */
export interface Source {
	readonly doc: Node;
	/** 原文在顶层块之外的部分：开头与结尾的空白。 */
	readonly head: string;
	readonly tail: string;
	readonly origin: WeakMap<Node, { index: number; text: string; before: string }>;
}

/** 读入一篇正文。认不出的顶层块整块保留原文。 */
export function readMarkdown(markdown: string): Source {
	const origin: Source['origin'] = new WeakMap();
	const tree = parseSource(markdown);
	const slice = (node: Nodes) =>
		markdown.slice(node.position?.start.offset ?? 0, node.position?.end.offset ?? 0);
	if (!tree?.children.length) {
		const text = markdown.trim() ? markdown : '';
		const first = text
			? schema.nodes.raw.create(null, schema.text(text))
			: schema.nodes.paragraph.create();
		if (text) origin.set(first, { index: 0, text, before: '' });
		return {
			doc: schema.nodes.doc.create(null, first),
			head: '',
			tail: text ? '' : markdown,
			origin,
		};
	}
	const reader = new Reader(markdown, slice);
	const blocks: Node[] = [];
	let end = 0;
	for (const [index, child] of (tree as Root).children.entries()) {
		const start = child.position?.start.offset ?? end;
		const text = slice(child);
		const node = reader.block(child) ?? raw(text);
		origin.set(node, { index, text, before: index === 0 ? '' : markdown.slice(end, start) });
		blocks.push(node);
		end = child.position?.end.offset ?? start;
	}
	const head = markdown.slice(0, tree.children[0]?.position?.start.offset ?? 0);
	return { doc: schema.nodes.doc.create(null, blocks), head, tail: markdown.slice(end), origin };
}

const raw = (text: string) => schema.nodes.raw.create(null, text ? schema.text(text) : undefined);

class Reader {
	private readonly markdown: string;
	private readonly slice: (node: Nodes) => string;
	constructor(markdown: string, slice: (node: Nodes) => string) {
		this.markdown = markdown;
		this.slice = slice;
	}

	/** 转不了时返回 null，由外层退回原文。 */
	block(node: Nodes, nested = false): Node | null {
		switch (node.type) {
			case 'paragraph': {
				const only = node.children.length === 1 ? node.children[0] : undefined;
				if (only?.type === 'image')
					return schema.nodes.figure.create({
						src: only.url,
						alt: only.alt ?? '',
						title: only.title ?? '',
					});
				const content = this.inline(node.children, nested);
				return content && schema.nodes.paragraph.create(null, content);
			}
			case 'heading': {
				const content = this.inline(node.children, true);
				return content && schema.nodes.heading.create({ level: node.depth }, content);
			}
			case 'blockquote':
				return this.quote(node);
			case 'list':
				return this.list(node);
			case 'code': {
				// 只认反引号围栏：缩进代码与波浪线围栏改写后会变样，留作原文。
				if (!/^`{3,}/.test(this.slice(node))) return null;
				const meta = node.meta ?? '';
				const title = /^title="([^"]*)"$/.exec(meta);
				if (meta && !title) return null;
				return schema.nodes.code_block.create(
					{ lang: node.lang ?? '', title: title?.[1] ?? '' },
					node.value ? schema.text(node.value) : undefined,
				);
			}
			case 'thematicBreak':
				return schema.nodes.rule.create();
			default:
				return null;
		}
	}

	private blocks(children: (BlockContent | Nodes)[]) {
		const out: Node[] = [];
		for (const child of children) {
			const node = this.block(child, true);
			if (!node) return null;
			out.push(node);
		}
		return out;
	}

	private quote(node: Blockquote) {
		const [first, ...rest] = node.children;
		const head = first?.type === 'paragraph' ? first.children[0] : undefined;
		const match =
			head?.type === 'text' &&
			first?.position &&
			this.markdown[first.position.start.offset ?? -1] === '[' &&
			/^\[!(note|tip|important|warning|caution)\][ \t]*([^\n]*)(?:\n|$)/i.exec(head.value);
		if (!match || first?.type !== 'paragraph' || head?.type !== 'text') {
			const content = this.blocks(node.children);
			return content && schema.nodes.blockquote.create(null, content);
		}
		// 标题只收纯文字：首行里有其他写法时退回原文。
		const remainder = head.value.slice(match[0].length);
		if (!match[0].endsWith('\n') && first.children.length > 1) return null;
		const kind = (match[1] as string).toLowerCase() as CalloutKind;
		const body: Node[] = [];
		if (remainder || first.children.length > 1) {
			const content = this.inline(
				[{ ...head, value: remainder }, ...first.children.slice(1)],
				true,
			);
			if (!content) return null;
			body.push(schema.nodes.paragraph.create(null, content));
		}
		const others = this.blocks(rest);
		if (!others) return null;
		body.push(...others);
		if (!body.length) body.push(schema.nodes.paragraph.create());
		return schema.nodes.callout.create({ kind, title: (match[2] as string).trim() }, body);
	}

	private list(node: List) {
		const items: Node[] = [];
		for (const item of node.children as ListItem[]) {
			const content = this.blocks(item.children);
			if (!content) return null;
			if (content[0]?.type !== schema.nodes.paragraph)
				content.unshift(schema.nodes.paragraph.create());
			items.push(schema.nodes.list_item.create({ checked: item.checked ?? null }, content));
		}
		const tight = !node.spread && node.children.every((item) => !item.spread);
		return node.ordered
			? schema.nodes.ordered_list.create({ start: node.start ?? 1, tight }, items)
			: schema.nodes.bullet_list.create({ tight }, items);
	}

	/** 容器里的原文片段不能跨行：跨行的原文带着容器的前缀，单独拿出来就不对了。 */
	private inline(children: PhrasingContent[], nested: boolean, marks: readonly Mark[] = []) {
		const out: Node[] = [];
		for (const child of children) {
			const result = this.phrasing(child, nested, marks);
			if (result === null) return null;
			out.push(...result);
		}
		return out;
	}

	private phrasing(node: PhrasingContent, nested: boolean, marks: readonly Mark[]): Node[] | null {
		const nest = (mark: Mark, children: PhrasingContent[]) =>
			this.inline(children, nested, mark.addToSet(marks));
		switch (node.type) {
			case 'text':
				return node.value ? [schema.text(node.value, marks)] : [];
			case 'strong':
				return nest(schema.marks.strong.create(), node.children);
			case 'emphasis':
				return nest(schema.marks.em.create(), node.children);
			case 'delete':
				return nest(schema.marks.strike.create(), node.children);
			case 'inlineCode':
				return node.value
					? [schema.text(node.value, schema.marks.code.create().addToSet(marks))]
					: this.literal(node, nested, marks);
			case 'link':
				return nest(
					schema.marks.link.create({ href: node.url, title: node.title ?? '' }),
					node.children,
				);
			case 'break':
				return [schema.nodes.hard_break.create()];
			case 'textDirective':
				// 没有标签与属性的「:名字」只是普通文字（比如 10:30），前台也照原样显示。
				if (this.slice(node) === `:${node.name}`) return [schema.text(`:${node.name}`, marks)];
				return this.literal(node, nested, marks);
			default:
				return this.literal(node, nested, marks);
		}
	}

	private literal(node: Nodes, nested: boolean, marks: readonly Mark[]) {
		const text = this.slice(node);
		if (!text || (nested && /[\r\n]/.test(text))) return null;
		return [schema.nodes.raw_inline.create({ text }, null, marks)];
	}
}

/** 写回 Markdown。没改动的顶层块照原文输出。 */
export function writeMarkdown(source: Source | null, doc: Node) {
	return layoutMarkdown(source, doc).text;
}

/** 写回 Markdown，并给出每个顶层块从第几行开始（从 1 数），供目录、检查结果与状态栏对行号。 */
export function layoutMarkdown(source: Source | null, doc: Node) {
	let out = source?.head ?? '';
	let line = 1 + newlines(out);
	const lines: number[] = [];
	const push = (text: string) => {
		out += text;
		line += newlines(text);
	};
	let previous: number | null = null;
	doc.forEach((block, _, index) => {
		const kept = source?.origin.get(block);
		const text = kept ? kept.text : serializeBlock(block);
		if (!text) {
			lines.push(line);
			previous = null;
			return;
		}
		if (index > 0 && out)
			push(kept && (previous === null || kept.index === previous + 1) ? kept.before : '\n\n');
		lines.push(line);
		push(text);
		previous = kept ? kept.index : null;
	});
	push(source?.tail ?? (out ? '\n' : ''));
	return { text: out, lines };
}

const newlines = (text: string) => text.split('\n').length - 1;

/* ── 生成 Markdown ───────────────────────────────────── */

function serializeBlock(node: Node): string {
	switch (node.type.name) {
		case 'paragraph':
			return inline(node);
		case 'heading':
			return `${'#'.repeat(node.attrs.level)} ${inline(node)
				.replace(/\n/g, ' ')
				.replace(/#+$/, (m) => `\\${m}`)}`;
		case 'blockquote':
			return prefix(children(node, false), '> ');
		case 'callout': {
			const title = escapeText(node.attrs.title, false);
			const head = `[!${node.attrs.kind.toUpperCase()}]${title ? ` ${title}` : ''}`;
			const body = children(node, false);
			return prefix(body ? `${head}\n${body}` : head, '> ');
		}
		case 'bullet_list':
		case 'ordered_list':
			return list(node);
		case 'code_block': {
			const text = node.textContent;
			const longest = Math.max(0, ...(text.match(/`+/g) ?? []).map((run) => run.length));
			const fence = '`'.repeat(Math.max(3, longest + 1));
			const info = [node.attrs.lang, node.attrs.title && `title="${node.attrs.title}"`]
				.filter(Boolean)
				.join(' ');
			return `${fence}${info}\n${text}${text ? '\n' : ''}${fence}`;
		}
		case 'figure':
			return image(node.attrs.src, node.attrs.alt, node.attrs.title);
		case 'rule':
			return '***';
		case 'raw':
			return node.textContent;
		default:
			throw new Error(`未知的块：${node.type.name}`);
	}
}

function children(node: Node, tight: boolean) {
	const parts: string[] = [];
	node.forEach((child) => {
		const text = serializeBlock(child);
		if (text) parts.push(text);
	});
	return parts.join(tight ? '\n' : '\n\n');
}

function prefix(text: string, first: string, rest = first) {
	return text
		.split('\n')
		.map((line, index) => {
			const lead = index === 0 ? first : rest;
			return line ? lead + line : lead.trimEnd();
		})
		.join('\n');
}

function list(node: Node) {
	const tight: boolean = node.attrs.tight;
	const ordered = node.type.name === 'ordered_list';
	const items: string[] = [];
	node.forEach((item, _, index) => {
		const marker = ordered ? `${node.attrs.start + index}. ` : '- ';
		const task = item.attrs.checked === null ? '' : item.attrs.checked ? '[x] ' : '[ ] ';
		const body = children(item, tight);
		items.push(prefix(task + body, marker, ' '.repeat(marker.length)));
	});
	return items.join(tight ? '\n' : '\n\n');
}

function image(src: string, alt: string, title: string) {
	const url = /[\s()<>]/.test(src) ? `<${src.replace(/[<>]/g, (c) => `\\${c}`)}>` : src;
	const label = alt.replace(/[\\[\]]/g, (c) => `\\${c}`);
	return `![${label}](${url}${title ? ` "${title.replace(/["\\]/g, (c) => `\\${c}`)}"` : ''})`;
}

/* ── 行内 ───────────────────────────────────────────── */

const order = ['link', 'strong', 'em', 'strike'] as const;
const delimiters: Record<string, string> = { strong: '**', em: '*', strike: '~~' };

function sorted(node: Node | undefined) {
	if (!node) return [];
	return node.marks
		.filter((mark) => mark.type.name !== 'code')
		.sort((a, b) => order.indexOf(a.type.name as never) - order.indexOf(b.type.name as never));
}

function common(open: readonly Mark[], marks: readonly Mark[]) {
	let keep = 0;
	while (keep < open.length && keep < marks.length && (open[keep] as Mark).eq(marks[keep] as Mark))
		keep++;
	return keep;
}

function inline(parent: Node) {
	let out = '';
	const open: Mark[] = [];
	const close = (count: number) => {
		while (open.length > count) out += closing(open.pop() as Mark);
	};
	const pieces: Node[] = [];
	parent.forEach((child) => {
		pieces.push(child);
	});
	for (const [index, child] of pieces.entries()) {
		const marks = sorted(child);
		let text = child.isText ? (child.text ?? '') : '';
		let keep = common(open, marks);
		// 分隔符挨着空白就不成立：开头的空白放在新开的分隔符外面。
		if (marks.length > keep) {
			const lead = /^\s+/.exec(text)?.[0] ?? '';
			if (lead) {
				close(keep);
				out += escapeText(lead, atLineStart(out));
				text = text.slice(lead.length);
			}
		}
		keep = common(open, marks);
		close(keep);
		for (const mark of marks.slice(keep)) {
			out += opening(mark);
			open.push(mark);
		}
		// 结尾的空白同理，放在随后要关上的分隔符外面。
		const after = common(open, sorted(pieces[index + 1]));
		const trail = after < open.length ? (/\s+$/.exec(text)?.[0] ?? '') : '';
		if (trail) text = text.slice(0, -trail.length);
		if (child.isText)
			out += child.marks.some((mark) => mark.type.name === 'code')
				? code(text)
				: escapeText(text, atLineStart(out));
		else if (child.type.name === 'hard_break') out += '\\\n';
		else if (child.type.name === 'raw_inline') out += child.attrs.text;
		if (trail) {
			close(after);
			out += escapeText(trail, false);
		}
	}
	close(0);
	return out;
}

function opening(mark: Mark) {
	return mark.type.name === 'link' ? '[' : (delimiters[mark.type.name] ?? '');
}

function closing(mark: Mark) {
	if (mark.type.name !== 'link') return delimiters[mark.type.name] ?? '';
	const { href, title } = mark.attrs as { href: string; title: string };
	const url = /[\s()<>]/.test(href) ? `<${href.replace(/[<>]/g, (c) => `\\${c}`)}>` : href;
	return `](${url}${title ? ` "${title.replace(/["\\]/g, (c) => `\\${c}`)}"` : ''})`;
}

function code(text: string) {
	const longest = Math.max(0, ...(text.match(/`+/g) ?? []).map((run) => run.length));
	const fence = '`'.repeat(longest + 1);
	const pad = /^`|`$/.test(text) || (/^ .* $/.test(text) && text.trim()) ? ' ' : '';
	return fence + pad + text + pad + fence;
}

const atLineStart = (out: string) => out === '' || out.endsWith('\n');

/**
 * 普通文字里可能被读成写法的字符一律转义：着重、代码、链接、HTML、公式、删除线、
 * 本站的高亮与遮罩分隔符、行内指令、字符实体，以及行首的标题、引用、列表与分隔线。
 */
export function escapeText(text: string, lineStart: boolean) {
	let out = text
		.replace(/[\\`*_[\]<>{}$~|]/g, (c) => `\\${c}`)
		.replace(/=(?==)/g, '\\=')
		.replace(/:(?=[\p{L}\p{N}])/gu, '\\:')
		.replace(/&(?=#\d+;|#x[\da-f]+;|[a-z][a-z\d]*;)/gi, '\\&');
	// 行首的标题、引用、列表、分隔线与 Setext 标题下划线。段落中间的文字不在行首，不必转义。
	out = out.replace(
		/(^|\n)([ \t]*)([#>+\-=]|\d+(?=[.)]))/g,
		(whole, start: string, space: string, lead: string, offset: number) => {
			if (offset === 0 && !start && !lineStart) return whole;
			return /^\d/.test(lead) ? `${start}${space}${lead}\\` : `${start}${space}\\${lead}`;
		},
	);
	return out;
}
