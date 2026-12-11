import type { ElementContent as Child, Element } from 'hast';
import { h } from 'hastscript';
import type { Blockquote, Code, Heading, Html, ListItem, Nodes, Paragraph } from 'mdast';
import type { ContainerDirective, LeafDirective, TextDirective } from 'mdast-util-directive';
import remarkCjkFriendly from 'remark-cjk-friendly';
import cjkStrike from 'remark-cjk-friendly-gfm-strikethrough';
import remarkDirective from 'remark-directive';
import remarkGfm from 'remark-gfm';
import remarkMath from 'remark-math';
import remarkParse from 'remark-parse';
import remarkRehype, { defaultHandlers, type Options } from 'remark-rehype';
import { unified } from 'unified';
import { visit } from 'unist-util-visit';
import { VFile } from 'vfile';
import { clean, filterRaw } from './html.ts';
import { foldLines, isTag, remarkMarks, resolveMarks, splitLines, text } from './inline.ts';

export type Slot = Code | { type: 'math' | 'inlineMath'; value: string };
const parser = unified()
	.use(remarkParse)
	.use(remarkGfm)
	.use(remarkCjkFriendly)
	.use(cjkStrike)
	.use(remarkMath)
	.use(remarkDirective)
	.use(remarkMarks)
	.freeze();
type State = Parameters<typeof defaultHandlers.paragraph>[0];
const kinds = new Map(
	Object.entries({
		note: '说明',
		tip: '技巧',
		important: '要点',
		warning: '注意',
		caution: '危险',
	}),
);

function positioned(element: Element, node: Nodes) {
	if (node.position) element.position = node.position;
	return element;
}

function quote(state: State, node: Blockquote, markdown: string) {
	const body = state.all(node);
	const first = body[0];
	const last = body.at(-1);
	if (isTag(first, 'p')) {
		const head = first.children[0];
		const match =
			head?.type === 'text' && /^\[!(note|tip|important|warning|caution)\][ \t]*/i.exec(head.value);
		if (match && head.type === 'text') {
			const kind = (match[1] as string).toLowerCase();
			head.value = head.value.slice(match[0].length);
			const [title = [], ...rest] = splitLines(first.children);
			// 标题独占首行，正文里的硬换行仍交给段落本身处理。
			first.children = afterFirstLine(first.children);
			if (!rest.length) body.shift();
			else if (first.position && first.position.start.offset !== undefined) {
				const pos = first.position;
				const newline = /\r\n?|\n/.exec(markdown.slice(pos.start.offset, pos.end.offset));
				if (newline)
					first.position = {
						...pos,
						start: {
							line: pos.start.line + 1,
							column: 1,
							offset: (pos.start.offset ?? 0) + newline.index + newline[0].length,
						},
					};
			}
			return positioned(
				h(
					'aside.md-callout',
					{ dataKind: kind },
					h(
						'p.md-callout-title',
						title.length && title.some((n) => n.type !== 'text' || n.value)
							? title
							: kinds.get(kind),
					),
					h('div.md-callout-body', body),
				),
				node,
			);
		}
	}
	if (isTag(last, 'p')) {
		const firstText = last.children[0];
		const whole = firstText?.type === 'text' && firstText.value.startsWith('——');
		const lines = whole ? [last.children] : splitLines(last.children);
		const credit = lines.at(-1) ?? [];
		const dash = credit[0];
		if (dash?.type === 'text' && /^——/.test(dash.value)) {
			const caption = [text(dash.value.replace(/^——[ \t]*/, '')), ...credit.slice(1)];
			if (lines.length === 1) body.pop();
			else last.children = beforeLastLine(last.children);
			return positioned(
				h('figure.md-quote', h('blockquote', body), h('figcaption', caption)),
				node,
			);
		}
	}
	return positioned(h('blockquote', body), node);
}

// 只剪掉标题或出处所在的一行，保留其余软、硬换行的区别。
function cutLine(children: Child[], fromEnd: boolean): Child[] | undefined {
	const order = fromEnd ? children.slice().reverse() : children;
	for (const [i, child] of order.entries()) {
		let kept: Child[] | undefined;
		if (isTag(child, 'br')) kept = [];
		else if (child.type === 'text') {
			const breaks = fromEnd ? /(?:\r\n?|\n)([^\r\n]*)$/ : /^[^\r\n]*(?:\r\n?|\n)/;
			const match = breaks.exec(child.value);
			if (match)
				kept = [
					text(fromEnd ? child.value.slice(0, match.index) : child.value.slice(match[0].length)),
				];
		} else if (child.type === 'element') {
			const nested = cutLine(child.children, fromEnd);
			if (nested) kept = [{ ...child, children: nested }];
		}
		if (kept)
			return fromEnd
				? [...children.slice(0, children.length - i - 1), ...kept]
				: [...kept, ...children.slice(i + 1)];
	}
}
const afterFirstLine = (children: Child[]) => cutLine(children, false) ?? [];
const beforeLastLine = (children: Child[]) => cutLine(children, true) ?? [];

export function parse(markdown: string) {
	const file = new VFile(markdown);
	const md = parser.parse(file);
	const literals = new WeakSet<Element>();
	const slots: Slot[] = [];
	let hasRaw = false;
	const source = (node: Nodes) =>
		markdown.slice(node.position?.start.offset, node.position?.end.offset);
	function slot(node: Slot, origin: Nodes) {
		const index = slots.push(node) - 1;
		return positioned(h(node.type === 'inlineMath' ? 'span' : 'div', { dataSlot: index }), origin);
	}
	function literal(node: LeafDirective | ContainerDirective | TextDirective) {
		const value = source(node);
		if (node.type === 'textDirective') return text(value);
		const paragraph = positioned(h('p', value), node);
		literals.add(paragraph);
		return paragraph;
	}

	const handlers: NonNullable<Options['handlers']> = {
		break: (_, node) => positioned(h('br'), node),
		gardenDelimiter: (_, node) => h('md-delimiter', { symbol: node.value }),
		code: (_, node: Code) => slot(node, node),
		inlineMath: (_, node) => slot(node, node),
		math: (_, node) => slot(node, node),
		html: (_, node: Html) => {
			hasRaw = true;
			return {
				type: 'raw',
				value: filterRaw(node.value),
				...(node.position && { position: node.position }),
			};
		},
		paragraph(state, node: Paragraph) {
			const only = node.children[0];
			if (
				node.children.length === 1 &&
				only?.type === 'inlineMath' &&
				source(only).startsWith('$$')
			) {
				return slot({ type: 'math', value: only.value }, node);
			}
			return positioned(h('p', resolveMarks(state.all(node))), node);
		},
		heading: (state, node: Heading) =>
			positioned(h(`h${node.depth}`, resolveMarks(state.all(node))), node),
		listItem(state, node: ListItem, parent) {
			// GFM 会拆掉紧凑列表的段落。独占段落的图和链接须留到媒体、文章卡片这一步。
			const keep =
				parent?.type === 'list' &&
				node.children.some(
					(child) =>
						child.type === 'paragraph' &&
						child.children.every(
							(n) =>
								['image', 'imageReference', 'link', 'linkReference', 'break'].includes(n.type) ||
								(n.type === 'text' && !n.value.trim()),
						),
				);
			return defaultHandlers.listItem(state, node, keep ? { ...parent, spread: true } : parent);
		},
		blockquote: (state, node: Blockquote) => quote(state, node, markdown),
		textDirective: (_, node: TextDirective) => literal(node),
		leafDirective(_, node: LeafDirective) {
			const id = node.attributes?.id ?? '';
			const bili = node.name === 'bilibili';
			if (
				node.children.length ||
				Object.keys(node.attributes ?? {}).length !== 1 ||
				!(bili ? /^BV[A-Za-z0-9]{10}$/.test(id) : node.name === 'youtube' && /^[\w-]{11}$/.test(id))
			)
				return literal(node);
			const href = bili
				? `https://www.bilibili.com/video/${id}/`
				: `https://www.youtube.com/watch?v=${id}`;
			return positioned(
				h(
					'figure.md-video',
					{ dataProvider: node.name, dataId: id },
					h('a', { href }, bili ? '在哔哩哔哩观看' : '在 YouTube 观看'),
				),
				node,
			);
		},
		containerDirective(state, node: ContainerDirective) {
			if (node.name !== 'details' && node.name !== 'poem') return literal(node);
			const head = node.children[0];
			const hasLabel = head?.type === 'paragraph' && head.data?.directiveLabel;
			const body = state.all(hasLabel ? { ...node, children: node.children.slice(1) } : node);
			if (node.name === 'details')
				return positioned(
					h('details', h('summary', hasLabel ? resolveMarks(state.all(head)) : '展开'), body),
					node,
				);
			for (const block of body)
				if (isTag(block, 'p')) {
					block.children = splitLines(block.children).map((line) => h('span.md-line', line));
				}
			return positioned(h('div.md-poem', body), node);
		},
	};
	// 引用式链接和强调等行内容器也可单独包含一对定界符。
	for (const type of ['link', 'linkReference', 'strong', 'emphasis', 'delete'] as const) {
		const convert = defaultHandlers[type] as NonNullable<typeof handlers.link>;
		handlers[type] = (state, node, parent) => {
			const result = convert(state, node, parent);
			if (result && !Array.isArray(result) && result.type === 'element')
				result.children = resolveMarks(result.children);
			return result;
		};
	}
	// 脚注名可能含有与 GFM 重复引用后缀相同的文字，先映射到互不相交的数字。
	const notes = new Map<string, string>();
	visit(md, (node) => {
		if (node.type === 'footnoteReference' || node.type === 'footnoteDefinition') {
			const key = node.identifier.toUpperCase();
			if (!notes.has(key)) notes.set(key, String(notes.size + 1));
			node.identifier = notes.get(key) as string;
		}
	});
	const tree = remarkRehype({
		handlers,
		clobberPrefix: '',
		footnoteLabel: '注释',
		footnoteLabelProperties: {},
		footnoteBackLabel: (index, again) =>
			`返回第 ${index + 1} 条注释的引用${again > 1 ? `（第 ${again} 处）` : ''}`,
	})(md, file);
	// 紧凑列表的段落在转 HAST 时会被展开，需一并处理其行内换行。
	visit(tree, 'element', (node) => {
		if (literals.has(node)) return;
		for (const key of ['src', 'href'] as const) {
			const url = node.properties[key];
			if (typeof url === 'string')
				node.properties[key] = url.replace(/^[a-z][a-z\d+.-]*:/i, (scheme) => scheme.toLowerCase());
		}
		if (node.tagName === 'td' || node.tagName === 'th') node.children = resolveMarks(node.children);
		if (
			['p', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'td', 'th', 'summary', 'figcaption', 'li'].includes(
				node.tagName,
			)
		) {
			if (node.tagName === 'li') {
				let run: Child[] = [];
				for (const child of node.children) {
					if (
						child.type === 'element' &&
						['p', 'ul', 'ol', 'div', 'figure', 'blockquote', 'aside', 'details'].includes(
							child.tagName,
						)
					) {
						foldLines(run);
						run = [];
					} else run.push(child);
				}
				foldLines(run);
			} else foldLines(node.children);
		}
	});
	return { tree: clean(tree, hasRaw, file), slots };
}
