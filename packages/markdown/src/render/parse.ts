import type { ElementContent as Child, Element, Root } from 'hast';
import { toString as plainText } from 'hast-util-to-string';
import { h } from 'hastscript';
import type { Blockquote, Code, Heading, ListItem, Nodes, Paragraph } from 'mdast';
import type { ContainerDirective, LeafDirective } from 'mdast-util-directive';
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
import { webUrl } from '../address.ts';
import { type Fence, readFence } from '../fence.ts';
import { OverBudget, remarkBudget } from './budget.ts';
import { clean, filterRaw, inlineHtml } from './html.ts';
import { foldLines, isTag, remarkMarks, resolveMarks, splitLines, text } from './inline.ts';
import { remarkFormulas } from './math.ts';

export type Slot =
	| { type: 'code'; value: string; fence: Fence }
	| { type: 'math' | 'inlineMath'; value: string };
const parser = unified()
	.use(remarkParse)
	// 单个 `~` 在中文里表示范围（10~20 度），只认 `~~删除~~`。
	.use(remarkGfm, { singleTilde: false })
	.use(remarkCjkFriendly)
	.use(cjkStrike, { singleTilde: false })
	.use(remarkMath)
	.use(remarkDirective);
const processor = (markdown: string) =>
	parser().use(remarkFormulas, markdown).use(remarkMarks, markdown).use(remarkBudget, markdown);
type State = Parameters<typeof defaultHandlers.paragraph>[0];
/** 提示块的种类与默认标题。 */
export const callouts = new Map(
	Object.entries({
		note: '说明',
		tip: '技巧',
		important: '要点',
		warning: '注意',
		caution: '危险',
	}),
);

/** 引用块开头的 `[!种类]`，写成 `\[` 的不算。offset 是这一段从正文的哪里开始。 */
export function calloutHead(value: string, offset: number | undefined, markdown: string) {
	return markdown[offset ?? -1] === '[' ? /^\[!([^[\]\r\n]{1,40})\][ \t]*/u.exec(value) : null;
}

/** 能用的容器指令。 */
export const containers = new Set(['details', 'poem']);

/** 视频指令指向的页面；写法不对或不认识的平台给空，按原文显示。 */
export function videoUrl(node: LeafDirective, source: string) {
	const id = node.attributes?.id ?? '';
	const bili = node.name === 'bilibili';
	if (
		node.children.length ||
		!/^::[\w-]+(?:\[\])?\{\s*(?:#[\w-]+|id\s*=\s*(?:"[^"]*"|'[^']*'|[^\s}]+))\s*\}$/.test(source) ||
		Object.keys(node.attributes ?? {}).length !== 1 ||
		!(bili ? /^BV[A-Za-z0-9]{10}$/.test(id) : node.name === 'youtube' && /^[\w-]{11}$/.test(id))
	)
		return;
	return bili ? `https://www.bilibili.com/video/${id}/` : `https://www.youtube.com/watch?v=${id}`;
}

/** 一句话的引文排成大字，长引文保持正文字号。门槛按全角字数估算，大约是大字的三行。 */
const pullLimit = 60;
function quotation(body: Child[]) {
	const blocks = body.filter((child) => child.type === 'element');
	const [first] = blocks;
	const pull =
		blocks.length === 1 && isTag(first, 'p') && [...plainText(first)].length <= pullLimit;
	return h(pull ? 'blockquote.md-pull' : 'blockquote', body);
}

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
			head?.type === 'text'
				? calloutHead(head.value, first.position?.start.offset, markdown)
				: null;
		const kind = match?.[1]?.toLowerCase() ?? '';
		const name = callouts.get(kind);
		if (name && head?.type === 'text') {
			head.value = head.value.slice(match?.[0].length);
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
						title.length && title.some((n) => n.type !== 'text' || n.value) ? title : name,
					),
					h('div.md-callout-body', body),
				),
				node,
			);
		}
	}
	if (isTag(last, 'p')) {
		const firstText = last.children[0];
		const whole = body.length > 1 && firstText?.type === 'text' && firstText.value.startsWith('——');
		const lines = whole ? [last.children] : splitLines(last.children);
		const credit = lines.at(-1) ?? [];
		const dash = credit[0];
		if (dash?.type === 'text' && /^——/.test(dash.value)) {
			const caption = [text(dash.value.replace(/^——[ \t]*/, '')), ...credit.slice(1)];
			if (lines.length === 1) body.pop();
			else last.children = beforeLastLine(last.children);
			const figcaption = h('figcaption', caption);
			if (last.position)
				figcaption.position = {
					start: whole
						? last.position.start
						: { ...last.position.start, line: last.position.end.line },
					end: last.position.end,
				};
			return positioned(h('figure.md-quote', quotation(body), figcaption), node);
		}
	}
	return positioned(quotation(body), node);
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

/** 只解析不渲染，写法与前台完全一致。写得太复杂时抛 OverBudget，前台会整篇按原文显示。 */
export const parseSource = (markdown: string) => processor(markdown).parse(markdown);

export function parse(markdown: string, forExcerpt = false) {
	const file = new VFile(markdown);
	const slots: Slot[] = [];
	let md: ReturnType<typeof parser.parse>;
	try {
		md = processor(markdown).parse(file);
	} catch (error) {
		if (!(error instanceof OverBudget)) throw error;
		const tree: Root = {
			type: 'root',
			children: [h('pre.md-plain', { dataReason: error.reason }, markdown.replaceAll('\0', '�'))],
		};
		return { tree, slots, hasFootnotes: false };
	}
	let hasRaw = false;
	const source = (node: Nodes) =>
		markdown.slice(node.position?.start.offset, node.position?.end.offset);
	function slot(node: Slot, origin: Nodes) {
		const index = slots.push(node) - 1;
		return positioned(h(node.type === 'inlineMath' ? 'span' : 'div', { dataSlot: index }), origin);
	}
	function literal(state: State, node: LeafDirective | ContainerDirective) {
		if (forExcerpt) {
			if (node.type === 'leafDirective') return [];
			return state.all({
				...node,
				children: node.children.filter(
					(child) => !(child.type === 'paragraph' && child.data?.directiveLabel),
				),
			});
		}
		const value = source(node).replaceAll('\0', '�');
		const span = /[\r\n]|[ \t]{2}/.test(value) ? h('span.md-literal', value) : text(value);
		return positioned(h('p', [span]), node);
	}

	const handlers: NonNullable<Options['handlers']> = {
		break: (_, node) => positioned(h('br'), node),
		gardenDelimiter: (_, node) => h('md-delimiter', { symbol: node.value }),
		code: (_, node: Code) =>
			slot({ type: 'code', value: node.value, fence: readFence(source(node)) }, node),
		plainTable: (_, node) =>
			positioned(
				h('pre.md-plain', { dataReason: 'table' }, source(node).replaceAll('\0', '�')),
				node,
			),
		inlineMath: (_, node) => slot({ type: 'inlineMath', value: node.value }, node),
		math: (_, node) => slot({ type: 'math', value: node.value }, node),
		html: (_, node, parent) => {
			hasRaw = true;
			return {
				type: 'raw',
				value: filterRaw(node.value, inlineHtml(parent)),
				...(node.position && { position: node.position }),
			};
		},
		tableRow(state, row, parent) {
			const head = parent?.type === 'table' && parent.children[0] === row;
			const align = parent?.type === 'table' ? (parent.align ?? []) : [];
			const cells = align.map((direction, i) => {
				const cell = row.children[i];
				const element = h(
					head ? 'th' : 'td',
					{ align: direction },
					cell ? resolveMarks(state.all(cell)) : [],
				);
				return cell ? positioned(element, cell) : element;
			});
			return positioned(h('tr', state.wrap(cells, true)), row);
		},
		paragraph: (state, node: Paragraph) => positioned(h('p', resolveMarks(state.all(node))), node),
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
		leafDirective(state, node: LeafDirective) {
			const href = videoUrl(node, source(node));
			if (!href) return literal(state, node);
			return positioned(
				h(
					'figure.md-video',
					{ dataProvider: node.name, dataId: node.attributes?.id },
					h('a', { href }, node.name === 'bilibili' ? '在哔哩哔哩观看' : '在 YouTube 观看'),
				),
				node,
			);
		},
		containerDirective(state, node: ContainerDirective) {
			if (!containers.has(node.name)) return literal(state, node);
			const head = node.children[0];
			const hasLabel = head?.type === 'paragraph' && head.data?.directiveLabel;
			const body = state.all(hasLabel ? { ...node, children: node.children.slice(1) } : node);
			if (node.name === 'details')
				return positioned(
					h(
						'details',
						h('summary', hasLabel && head.children.length ? resolveMarks(state.all(head)) : '展开'),
						body,
					),
					node,
				);
			return positioned(h('div.md-poem', body), node);
		},
	};
	// 引用式链接和强调等行内容器也可单独包含一对定界符。
	for (const type of ['link', 'linkReference', 'strong', 'emphasis', 'delete'] as const) {
		const convert = defaultHandlers[type] as NonNullable<typeof handlers.link>;
		handlers[type] = (state, node, parent) => {
			const result = convert(state, node, parent);
			if (result && !Array.isArray(result) && result.type === 'element') {
				result.children = resolveMarks(result.children);
			}
			return result;
		};
	}
	const tree = remarkRehype({
		handlers,
		clobberPrefix: '',
		footnoteLabel: '注释',
		footnoteLabelProperties: {},
		footnoteBackLabel: (index, again) =>
			`返回第 ${index + 1} 条注释的引用${again > 1 ? `（第 ${again} 处）` : ''}`,
		// 默认的「↩」正文字体里没有，在有的手机上还会变成表情。
		footnoteBackContent: (_, again) => [text('↑'), ...(again > 1 ? [h('sup', String(again))] : [])],
	})(md, file);
	// 临时元素保住 Markdown 链接的边界，让嵌套关系能在净化后统一整理。
	if (hasRaw)
		visit(tree, 'element', (node) => {
			if (node.tagName === 'a') node.tagName = 'md-link';
		});
	const cleaned = clean(tree, hasRaw, file);
	function visible(child: Child): boolean {
		if (child.type === 'text') return !!child.value.trim();
		return (
			child.type === 'element' &&
			(child.tagName === 'img' ||
				child.tagName === 'br' ||
				child.properties.dataSlot !== undefined ||
				child.children.some(visible))
		);
	}
	function normalize(parent: Root | Element, lifted?: Element[], poem = false) {
		const children = [];
		for (const child of parent.children) {
			if (child.type !== 'element') {
				children.push(child);
				continue;
			}
			if (child.tagName === 'md-link') child.tagName = 'a';
			if (
				lifted &&
				isTag(child, 'sup') &&
				child.children.some((n) =>
					isTag(n, 'a') || isTag(n, 'md-link') ? n.properties.dataFootnoteRef !== undefined : false,
				)
			) {
				normalize(child);
				lifted.push(child);
				continue;
			}
			if (isTag(child, 'a')) {
				const after = lifted ?? [];
				normalize(child, after);
				if (
					lifted ||
					!webUrl(child.properties.href, true) ||
					(after.length && !child.children.some(visible))
				)
					children.push(...child.children);
				else children.push(child);
				if (!lifted) children.push(...after);
				continue;
			}
			const previous = lifted?.length;
			normalize(child, lifted, String(child.properties.className) === 'md-poem');
			if (lifted?.length !== previous && !child.children.length) continue;
			if (poem && isTag(child, 'p'))
				child.children = splitLines(child.children).map((line) => h('span.md-line', line));
			else if (
				child.tagName === 'li' ||
				/^(?:p|h[1-6]|th|td|summary|figcaption)$/.test(child.tagName)
			)
				foldBlock(child);
			children.push(child);
		}
		parent.children = children as Child[];
	}
	function foldBlock(node: Element) {
		if (node.tagName === 'li') {
			let run: Child[] = [];
			for (const child of node.children) {
				if (
					child.type === 'element' &&
					['p', 'pre', 'ul', 'ol', 'div', 'figure', 'blockquote', 'aside', 'details'].includes(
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
	normalize(cleaned);
	return { tree: cleaned, slots, hasFootnotes: !!md.data?.hasFootnotes };
}
