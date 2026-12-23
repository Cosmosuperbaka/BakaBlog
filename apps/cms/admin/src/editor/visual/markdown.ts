import { pairMarks, parseSource } from '@bakablog/markdown/source';
import type {
	BlockContent,
	Blockquote,
	Code,
	Image,
	List,
	ListItem,
	Nodes,
	PhrasingContent,
	Root,
} from 'mdast';
import type { Mark, Node } from 'prosemirror-model';
import { angled, autolink, destination, escapeText, quoted, wrapAddresses } from '../escape.ts';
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
	const reader = new Reader(markdown);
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
	const blocks: Node[] = [];
	let end = 0;
	for (const [index, child] of (tree as Root).children.entries()) {
		const start = child.position?.start.offset ?? end;
		const text = reader.slice(child);
		const node = reader.block(child) ?? raw(text);
		origin.set(node, { index, text, before: index === 0 ? '' : markdown.slice(end, start) });
		blocks.push(node);
		end = child.position?.end.offset ?? start;
	}
	const head = markdown.slice(0, tree.children[0]?.position?.start.offset ?? 0);
	return { doc: schema.nodes.doc.create(null, blocks), head, tail: markdown.slice(end), origin };
}

const raw = (text: string) => schema.nodes.raw.create(null, text ? schema.text(text) : undefined);

const figure = ({ url, alt, title }: Image) =>
	schema.nodes.figure.create({ src: url, alt: alt ?? '', title: title ?? '' });

/** 双引号里的文字按 Markdown 的规则还原：去掉反斜杠，换回字符引用。 */
function unquoted(text: string) {
	const [block] = parseSource(`[甲]: x ${text}`)?.children ?? [];
	return block?.type === 'definition' ? (block.title ?? '') : text.slice(1, -1);
}

class Reader {
	private readonly markdown: string;
	constructor(markdown: string) {
		this.markdown = markdown;
	}

	/** 这个节点在原文里的样子。 */
	slice(node: Nodes) {
		return this.markdown.slice(node.position?.start.offset ?? 0, node.position?.end.offset ?? 0);
	}

	/** 转不了时返回 null，由外层退回原文。 */
	block(node: Nodes, nested = false): Node | null {
		switch (node.type) {
			case 'paragraph': {
				const [first] = node.children;
				if (first?.type === 'image' && node.children.length === 1) return figure(first);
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
			case 'code':
				return this.code(node);
			case 'thematicBreak':
				return schema.nodes.rule.create();
			default:
				return null;
		}
	}

	private code(node: Code) {
		// 只认反引号围栏：缩进代码与波浪线围栏改写后会变样，留作原文。
		const info = /^`{3,}[ \t]*([^\r\n]*)/.exec(this.slice(node))?.[1]?.trimEnd();
		// 语言与文件名都可以不写；还标了要强调的行时留作原文。
		const parts =
			info !== undefined &&
			/^(?:(?!title="|\{)([^\s\\&]+)(?:[ \t]+|$))?(?:title=("(?:\\.|[^"\\])*"))?$/.exec(info);
		if (!parts) return null;
		const [, lang = '', title] = parts;
		return schema.nodes.code_block.create(
			{ lang, title: title ? unquoted(title) : '' },
			node.value ? schema.text(node.value) : undefined,
		);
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
		const children = first?.type === 'paragraph' ? this.settle(first.children) : [];
		const head = children[0];
		const match =
			head?.type === 'text' &&
			first?.position &&
			this.markdown[first.position.start.offset ?? -1] === '[' &&
			/^\[!(note|tip|important|warning|caution)\][ \t]*([^\n]*)(?:\n|$)/i.exec(head.value);
		if (!match || head?.type !== 'text') {
			const content = this.blocks(node.children);
			return content && schema.nodes.blockquote.create(null, content);
		}
		// 标题只收纯文字：首行里有其他写法时退回原文。
		const remainder = head.value.slice(match[0].length);
		if (!match[0].endsWith('\n') && children.length > 1) return null;
		const kind = (match[1] as string).toLowerCase() as CalloutKind;
		const body: Node[] = [];
		const [, next] = children;
		if (!remainder && next?.type === 'image' && children.length === 2) body.push(figure(next));
		else if (remainder || next) {
			const content = this.inline([{ ...head, value: remainder }, ...children.slice(1)], true);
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
			// 勾选框后面还没写字时，Markdown 只当它是普通文字；编辑时仍是一个空的勾选项。
			const [first, ...rest] = item.children;
			const empty = first?.type === 'paragraph' ? /^\[([ x])\]$/i.exec(this.slice(first)) : null;
			const content = this.blocks(empty ? rest : item.children);
			if (!content) return null;
			if (empty || content[0]?.type !== schema.nodes.paragraph)
				content.unshift(schema.nodes.paragraph.create());
			const checked = empty ? empty[1] !== ' ' : (item.checked ?? null);
			items.push(schema.nodes.list_item.create({ checked }, content));
		}
		const tight = !node.spread && node.children.every((item) => !item.spread);
		return node.ordered
			? schema.nodes.ordered_list.create({ start: node.start ?? 1, tight }, items)
			: schema.nodes.bullet_list.create({ tight }, items);
	}

	/** 落单的高亮、遮罩与注音分隔符前台照原样显示，这里也当成普通文字与相邻的字连起来。 */
	private settle(children: readonly PhrasingContent[]) {
		const pairs = pairMarks(
			children.map((child) => ({
				symbol: child.type === 'gardenDelimiter' ? child.value : '',
				text: child.type === 'text' ? child.value : '',
			})),
		);
		const paired = new Set([...pairs].flatMap(([start, { end, bar }]) => [start, end, bar]));
		const out: PhrasingContent[] = [];
		for (const [index, child] of children.entries()) {
			const plain =
				child.type === 'text' || (child.type === 'gardenDelimiter' && !paired.has(index))
					? child.value
					: null;
			const last = out.at(-1);
			if (plain === null) out.push(child);
			else if (last?.type === 'text') out[out.length - 1] = { ...last, value: last.value + plain };
			else out.push({ type: 'text', value: plain });
		}
		return out;
	}

	/** 容器里的原文片段不能跨行：跨行的原文带着容器的前缀，单独拿出来就不对了。 */
	private inline(children: PhrasingContent[], nested: boolean, marks: readonly Mark[] = []) {
		const out: Node[] = [];
		for (const child of this.settle(children)) {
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
	const writer = new Writer(doc);
	let out = source?.head ?? '';
	let line = 1 + newlines(out);
	const lines: number[] = [];
	const push = (text: string) => {
		out += text;
		line += newlines(text);
	};
	let previous: number | null = null;
	let last = '';
	doc.forEach((block, _, index) => {
		const kept = source?.origin.get(block);
		const text = kept ? kept.text : writer.block(block, last);
		if (!text) {
			lines.push(line);
			previous = null;
			return;
		}
		last = text;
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

/** 写好的段落按节点记着：节点不可变，每次输入只需重写正在改的那一段。 */
const written = new WeakMap<Node, { definitions: string; text: string }>();

interface Style {
	/** 给会构成写法的字符加反斜杠。 */
	slashes: boolean;
	/**
	 * 网址怎么写。bare：照字面写，渲染时自动成为链接；angle：字就是地址的链接写成 `<网址>`；
	 * wrap：普通文字里的网址也写成完整的链接，与后面紧跟着的写法隔开。
	 */
	addresses: 'bare' | 'angle' | 'wrap';
	/** 强调的分隔符夹在字母与标点之间不成立，把挨着的字母换成字符引用。 */
	guard: boolean;
}

/** 从最干净的写法试起，到最稳妥的为止。 */
const styles: Style[] = [
	{ slashes: false, addresses: 'bare', guard: false },
	{ slashes: false, addresses: 'angle', guard: false },
	{ slashes: true, addresses: 'bare', guard: false },
	{ slashes: true, addresses: 'angle', guard: false },
	{ slashes: true, addresses: 'wrap', guard: false },
	{ slashes: true, addresses: 'wrap', guard: true },
];

/** 写好的一块。 */
interface Part {
	node: Node;
	text: string;
}

class Writer {
	/**
	 * 文档里用到的定义（脚注、引用式链接）。同样一句「[甲]」，有没有对应的定义读法不同，
	 * 所以试读一段时要带上它们。
	 */
	private readonly definitions: string;

	constructor(doc: Node) {
		let definitions = '';
		doc.forEach((block) => {
			const label =
				block.type === schema.nodes.raw && /^ {0,3}(\[[^\]]+\]:)/.exec(block.textContent)?.[1];
			if (label) definitions += `\n\n${label} x`;
		});
		this.definitions = definitions;
	}

	/** before 是前一块写好的样子：紧挨着的两个列表要用不同的标记，否则会并成一个。 */
	block(node: Node, before = ''): string {
		switch (node.type) {
			case schema.nodes.paragraph:
				return this.textblock(node);
			case schema.nodes.heading:
				return `${'#'.repeat(node.attrs.level)} ${this.textblock(node)}`.trimEnd();
			case schema.nodes.blockquote:
				// 首段恰好以「[!note]」开头的文字不是提示框。
				return prefix(
					this.blocks(node).replace(/^(?=\[!(?:note|tip|important|warning|caution)\])/i, '\\'),
					'> ',
				);
			case schema.nodes.callout: {
				const head = `[!${node.attrs.kind.toUpperCase()}]`;
				const title = this.title(head, node.attrs.title);
				// 紧接在标题行下面，一行等号会把它变成章节标题，一行竖线与减号会把它变成表格。
				const body = this.blocks(node).replace(/^(?=(?:=+|[|:][|: \t-]*)[ \t]*(?:\n|$))/, '\\');
				const close = node.firstChild?.type !== schema.nodes.raw && interrupts(body);
				const gap = !body ? '' : close ? '\n' : '\n\n';
				return prefix(`${head}${title && ` ${title}`}${gap}${body}`, '> ');
			}
			case schema.nodes.bullet_list: {
				const marker = /^\s*-(?!\S)/.test(before) ? '* ' : '- ';
				return this.list(node, () => marker);
			}
			case schema.nodes.ordered_list: {
				const stop = /^\s*\d{1,9}\.(?!\S)/.test(before) ? ')' : '.';
				return this.list(node, (index) => `${node.attrs.start + index}${stop} `);
			}
			case schema.nodes.code_block: {
				const text = node.textContent;
				const fence = '`'.repeat(Math.max(3, longestRun(text) + 1));
				const info = [node.attrs.lang, node.attrs.title && `title=${quoted(node.attrs.title)}`]
					.filter(Boolean)
					.join(' ');
				return `${fence}${info}\n${text}${text ? '\n' : ''}${fence}`;
			}
			case schema.nodes.figure:
				return this.figure(node);
			case schema.nodes.rule:
				return '***';
			case schema.nodes.raw:
				return node.textContent;
			default:
				throw new Error(`未知的块：${node.type.name}`);
		}
	}

	/** 容器里写好的各块，空的略过。task 是写在首段前面的勾选框。 */
	private parts(node: Node, task = '') {
		const out: Part[] = [];
		node.forEach((child, _, index) => {
			let text = this.block(child, out.at(-1)?.text);
			if (task && index === 0) text = `${task} ${text}`.trimEnd();
			if (text) out.push({ node: child, text });
		});
		return out;
	}

	private blocks(node: Node) {
		return this.parts(node)
			.map((part) => part.text)
			.join('\n\n');
	}

	private list(node: Node, marker: (index: number) => string) {
		const items: Part[][] = [];
		node.forEach((item) => {
			const { checked } = item.attrs;
			items.push(this.parts(item, checked === null ? '' : checked ? '[x]' : '[ ]'));
		});
		// 有一处非空行不可，整个列表就都是松散的。
		const tight = node.attrs.tight && items.every(snug);
		return items
			.map((parts, index) => {
				let body = parts.map((part) => part.text).join(tight ? '\n' : '\n\n');
				// 以「[x]」开头的文字不是勾选框。
				if (node.child(index).attrs.checked === null)
					body = body.replace(/^(?=\[[ x]\](?:\s|$))/i, '\\');
				const lead = marker(index);
				// 星号后面接着一串星号，整行就是一条分隔线。
				if (lead === '* ') body = body.replace(/^\*{3}(?=\n|$)/, '---');
				return prefix(body, lead, ' '.repeat(lead.length));
			})
			.join(tight ? '\n' : '\n\n');
	}

	/** 提示框的标题只收纯文字。 */
	private title(head: string, title: string) {
		return (
			[title, escapeText(title)].find((text) => {
				const back = read(`> ${head} ${text}\n> 正文`);
				return back?.type === schema.nodes.callout && back.attrs.title === title;
			}) ?? escapeText(title)
		);
	}

	private figure(node: Node) {
		const { src, alt, title } = node.attrs;
		const tail = `](${destination(src)}${title && ` ${quoted(title)}`})`;
		const escaped = `![${escapeText(alt, { inBrackets: true })}${tail}`;
		return (
			[`![${alt}${tail}`, escaped].find((text) => {
				const back = read(text);
				return back?.type === schema.nodes.figure && back.hasMarkup(node.type, node.attrs);
			}) ?? escaped
		);
	}

	/**
	 * 段落与标题里的内容。先照字面写，按前台的读法读回来和文档比对，对得上就不用转义；
	 * 对不上才换下一种更稳妥的写法。
	 */
	private textblock(node: Node) {
		const known = written.get(node);
		if (known?.definitions === this.definitions) return known.text;
		let text = '';
		for (const style of styles) {
			const next = compose(node, style);
			if (next === text && style !== styles[0]) continue;
			text = next;
			if (this.faithful(node, text)) break;
		}
		written.set(node, { definitions: this.definitions, text });
		return text;
	}

	private faithful(node: Node, text: string) {
		if (!text) return true;
		const back = read((node.type === schema.nodes.heading ? '# ' : '') + text, this.definitions);
		return back?.type === node.type && alike(flatten(node), flatten(back));
	}
}

/** 按前台的读法读一块；不止一块时给 undefined。 */
function read(text: string, definitions = '') {
	const source = text + definitions;
	const [first] = parseSource(source)?.children ?? [];
	if (!first || (first.position?.end.offset ?? 0) < text.trimEnd().length) return;
	return new Reader(source).block(first);
}

const longestRun = (text: string) =>
	Math.max(0, ...(text.match(/`+/g) ?? []).map((run) => run.length));

function prefix(text: string, first: string, rest = first) {
	return text
		.split('\n')
		.map((line, index) => {
			const lead = index === 0 ? first : rest;
			return line ? lead + line : lead.trimEnd();
		})
		.join('\n');
}

/** 写好的一块不空行也不会并进前一行文字里。 */
function interrupts(text: string) {
	// 引用与列表可以在同一行里一层套一层。空的列表项、不从一数起的列表打断不了段落，套在里面也一样。
	const inner = text.replace(/^(?:> ?|(?:[-+*]|1[.)])[ \t]+(?=\S))+/, '');
	return !/^(?:[-+*]|\d+[.)])(?:\s|$)/.test(inner);
}

/** 列表的一项里，各块之间不空行也分得清。 */
function snug(parts: Part[]) {
	const { bullet_list, ordered_list, code_block, blockquote, callout } = schema.nodes;
	const quotes = [blockquote, callout] as Node['type'][];
	const others = [bullet_list, ordered_list, code_block] as Node['type'][];
	return parts.every(({ node: { type }, text }, index) => {
		const previous = parts[index - 1]?.node.type;
		if (!previous) return true;
		if (type === schema.nodes.raw || !interrupts(text)) return false;
		return others.includes(type) || (quotes.includes(type) && !quotes.includes(previous));
	});
}

/* ── 行内 ───────────────────────────────────────────── */

interface Glyph {
	char: string;
	/** 链接以外的标记；原文片段与硬换行各是一种。 */
	style: string;
	link: string;
	/** 字就是地址的链接：普通文字里的网址渲染出来也是这样。 */
	auto: boolean;
}

/** 摊平成逐字的样子，只留读者看得到的差别：两头与换行边上的空白会被 Markdown 去掉，不计。 */
function flatten(node: Node) {
	const heading = node.type === schema.nodes.heading;
	const glyphs: Glyph[] = [];
	node.forEach((child) => {
		const link = child.marks.find((mark) => mark.type === schema.marks.link);
		const text = child.isText ? (child.text ?? '') : (child.attrs.text ?? '\n');
		const style = child.isText
			? child.marks
					.map((mark) => mark.type.name)
					.filter((name) => name !== 'link')
					.sort()
					.join(' ')
			: heading && text === '\n'
				? ''
				: child.type.name;
		const href = link ? `${link.attrs.href}\n${link.attrs.title}` : '';
		const auto =
			!!link &&
			!link.attrs.title &&
			(autolink(text) === link.attrs.href || angled(text, link.attrs.href));
		const flat = heading || style.includes('code');
		for (const char of flat ? text.replaceAll('\n', ' ') : text)
			glyphs.push({ char, style, link: href, auto });
	});
	const edge = (glyph: Glyph | undefined) => !glyph || glyph.char === '\n';
	const blank = (glyph: Glyph | undefined) =>
		!!glyph && /[ \t]/.test(glyph.char) && !/code|raw/.test(glyph.style);
	const kept = glyphs.filter((glyph, index) => {
		if (!blank(glyph)) return true;
		let before = index;
		let after = index;
		while (blank(glyphs[before])) before--;
		while (blank(glyphs[after])) after++;
		return !edge(glyphs[before]) && !edge(glyphs[after]);
	});
	// 段落两头的换行显示不出来。
	while (kept.at(-1)?.char === '\n') kept.pop();
	while (kept[0]?.char === '\n') kept.shift();
	return kept;
}

function alike(mine: Glyph[], back: Glyph[]) {
	return (
		mine.length === back.length &&
		mine.every((glyph, index) => {
			const other = back[index] as Glyph;
			if (glyph.char !== other.char) return false;
			// 空白上的标记写不出来，也看不出来。
			if (/\s/.test(glyph.char) && !/code|raw|break/.test(glyph.style + other.style)) return true;
			return (
				glyph.style === other.style && (glyph.link === other.link || (!glyph.link && other.auto))
			);
		})
	);
}

/** 要写出的一截：不可拆的写法原样放进去，其余是文字。 */
interface Run {
	text: string;
	verbatim: boolean;
	marks: readonly Mark[];
}

const BREAK = '\\\n';
const has = (marks: readonly Mark[], mark: Mark) => marks.some((other) => other.eq(mark));

/** 把段落拆成要写的各截，并排好标记的嵌套次序。 */
function runs(parent: Node, addresses: Style['addresses']) {
	const heading = parent.type === schema.nodes.heading;
	const out: Run[] = [];
	parent.forEach((child) => {
		let marks = child.marks.filter((mark) => mark.type !== schema.marks.code);
		if (child.type === schema.nodes.raw_inline) {
			out.push({ text: child.attrs.text, verbatim: true, marks });
			return;
		}
		if (child.type === schema.nodes.hard_break) {
			// 标题写不了硬换行。
			out.push({ text: heading ? ' ' : BREAK, verbatim: !heading, marks });
			return;
		}
		const text = child.text ?? '';
		if (child.marks.length > marks.length) {
			out.push({ text: code(text.replaceAll('\n', ' ')), verbatim: true, marks });
			return;
		}
		const link = marks.find((mark) => mark.type === schema.marks.link);
		if (link && !link.attrs.title) {
			const bare = addresses === 'bare' && autolink(text) === link.attrs.href;
			const angle = !bare && angled(text, link.attrs.href);
			if (bare || angle) marks = marks.filter((mark) => mark !== link);
			if (angle) {
				out.push({ text: `<${text}>`, verbatim: true, marks });
				return;
			}
		}
		const plain = heading ? text.replaceAll('\n', ' ') : text.replace(/[ \t]+(?=\n)/g, '');
		out.push({ text: plain, verbatim: false, marks });
	});
	// 段落两头的换行显示不出来，留着反而多出一个反斜杠。
	while (out.at(-1)?.text === BREAK) out.pop();
	while (out[0]?.text === BREAK) out.shift();
	return nest(out);
}

/**
 * 空白与换行上的标记看不出来，只有两边都带着时才留。其余的标记按延续的长短排：
 * 长的在外、短的在内，少切几次，分隔符也不会挤在一起认不清。
 */
function nest(pieces: Run[]) {
	const blank = (piece: Run | undefined) => !!piece && (piece.text === BREAK || !piece.text.trim());
	for (const [index, piece] of pieces.entries()) {
		if (!blank(piece)) continue;
		const before = pieces[index - 1]?.marks ?? [];
		const after = pieces.slice(index + 1).find((next) => !blank(next))?.marks ?? [];
		piece.marks = piece.marks.filter((mark) => has(before, mark) && has(after, mark));
		if (piece.text === BREAK) piece.marks = before.filter((mark) => has(after, mark));
	}
	const reach = (mark: Mark, from: number) => {
		let to = from;
		while (to < pieces.length && has((pieces[to] as Run).marks, mark)) to++;
		return to;
	};
	let open: readonly Mark[] = [];
	for (const [index, piece] of pieces.entries()) {
		const kept: Mark[] = [];
		for (const mark of open) {
			if (!has(piece.marks, mark)) break;
			kept.push(mark);
		}
		const fresh = piece.marks
			.filter((mark) => !has(kept, mark))
			.sort((a, b) => reach(b, index) - reach(a, index));
		open = piece.marks = [...kept, ...fresh];
	}
	return pieces;
}

function common(open: readonly Mark[], marks: readonly Mark[]) {
	let keep = 0;
	while (keep < open.length && keep < marks.length && (open[keep] as Mark).eq(marks[keep] as Mark))
		keep++;
	return keep;
}

const delimiters: Record<string, string> = { strong: '**', em: '*', strike: '~~' };

/** 把一段写成 Markdown。mark 为真的几截是强调的分隔符。 */
function compose(parent: Node, { slashes, addresses, guard }: Style) {
	const heading = parent.type === schema.nodes.heading;
	const pieces = runs(parent, addresses);
	const out: { text: string; mark: boolean }[] = [];
	/** 这一行到此为止只有空白。 */
	let fresh = !heading;
	const push = (text: string, mark = false) => {
		if (!text) return;
		// 行尾的两个空格会成为硬换行。
		const last = out.at(-1);
		if (last && /^\\?\n/.test(text)) last.text = last.text.replace(/[ \t]+$/, '');
		out.push({ text, mark });
		const line = text.lastIndexOf('\n');
		fresh = !text.slice(line + 1).trim() && (line >= 0 || fresh);
	};
	const open: Mark[] = [];
	const close = (count: number) => {
		while (open.length > count) {
			const mark = open.pop() as Mark;
			push(closing(mark), mark.type !== schema.marks.link);
		}
	};
	const literal = (text: string) => {
		if (!slashes) return text;
		const place = {
			atLineStart: fresh,
			inBrackets: open.some((mark) => mark.type === schema.marks.link),
		};
		const written = addresses === 'wrap' ? wrapAddresses(text, place) : escapeText(text, place);
		// 紧跟在方括号后面的这些字符会让它变成链接、定义或指令。
		return out.at(-1)?.text.endsWith(']') && /^[:({[]/.test(written) ? `\\${written}` : written;
	};
	for (const [index, { text: whole, verbatim, marks }] of pieces.entries()) {
		let text = whole;
		// 分隔符挨着空白就不成立：开头的空白放在新开的分隔符外面。
		const lead = common(open, marks) < marks.length && !verbatim ? /^\s*/.exec(text)?.[0] : '';
		close(common(open, marks));
		if (lead) {
			push(lead);
			text = text.slice(lead.length);
		}
		for (const mark of marks.slice(open.length)) {
			const link = mark.type === schema.marks.link;
			push(link ? '[' : (delimiters[mark.type.name] as string), !link);
			open.push(mark);
		}
		// 结尾的空白同理，放在随后要关上的分隔符外面。
		const after = common(open, pieces[index + 1]?.marks ?? []);
		const trail = after < open.length && !verbatim ? (/\s*$/.exec(text)?.[0] as string) : '';
		if (trail) text = text.slice(0, -trail.length);
		push(verbatim ? text : literal(text));
		if (trail) {
			close(after);
			push(trail);
		}
	}
	close(0);
	if (guard) guardMarks(out);
	// 段首四个空格会变成代码块。
	const text = out
		.map((part) => part.text)
		.join('')
		.replace(/^[ \t]+|[ \t]+$/g, '');
	// 标题末尾隔着空格的井号会被当成收尾。
	return heading && slashes ? text.replace(/(^|[ \t])(#+)$/, '$1\\$2') : text;
}

/** 一串分隔符一边是字母、一边是标点时不成立。把字母写成字符引用，两边就都是标点。 */
function guardMarks(parts: { text: string; mark: boolean }[]) {
	const reference = (char: string) => `&#x${(char.codePointAt(0) as number).toString(16)};`;
	for (const [index, part] of parts.entries()) {
		if (!part.mark || parts[index - 1]?.mark) continue;
		const before = parts[index - 1];
		const after = parts.slice(index).find((next) => !next.mark);
		if (before && after && /[^\p{L}\p{N}\s]$/u.test(before.text))
			after.text = after.text.replace(/^[\p{L}\p{N}]/u, reference);
		else if (before && after && /^[^\p{L}\p{N}\s]/u.test(after.text))
			before.text = before.text.replace(
				/(\\?)([\p{L}\p{N}])$/u,
				// 字母前面的反斜杠原本不用转义，换成字符引用后就要了。
				(_, slash: string, char: string) => slash + slash + reference(char),
			);
	}
}

function closing(mark: Mark) {
	if (mark.type !== schema.marks.link) return delimiters[mark.type.name] as string;
	const { href, title } = mark.attrs;
	return `](${destination(href)}${title && ` ${quoted(title)}`})`;
}

function code(text: string) {
	const fence = '`'.repeat(longestRun(text) + 1);
	const pad = /^`|`$/.test(text) || (/^ .* $/.test(text) && text.trim()) ? ' ' : '';
	return fence + pad + text + pad + fence;
}
