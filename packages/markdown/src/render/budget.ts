import type { Literal, Nodes, Root } from 'mdast';
import type { Processor } from 'unified';
import { nestedTag } from './html.ts';
import type { Construct, TokenType as Token } from './syntax.ts';

export const limits = Object.freeze({
	depth: 100,
	/** 行内的标记配对时，整篇一共最多往回找这么多步。 */
	scanSteps: 100_000_000,
	footnoteRefs: 2000,
	footnoteCandidates: 16_000,
	definitions: 2000,
	tableCells: 4000,
	tableColumns: 64,
	codeLines: 2000,
	codeChars: 100_000,
	mermaidChars: 12_000,
	cacheEntries: 128,
	cacheChars: 2_000_000,
	imageSizesChars: 200,
	placeholderChars: 4096,
	mathChars: 8000,
	mathDepth: 500,
	mathSize: 20,
	mathExpand: 1000,
	mathEm: 100,
});

declare module 'mdast' {
	interface RootContentMap {
		plainTable: Literal & { type: 'plainTable' };
	}
}

export type Excess = 'depth' | 'marks' | 'footnotes' | 'footnote-candidates' | 'definitions';

/** 正文写得太复杂，解析到第 line 行时停下。 */
export class OverBudget extends Error {
	readonly reason: Excess;
	readonly line: number;
	constructor(reason: Excess, line = 1) {
		super(reason);
		this.reason = reason;
		this.line = line;
	}
}

function largeTable(rows: number, columns: number) {
	return columns > limits.tableColumns || rows * columns > limits.tableCells;
}

type Resolver = NonNullable<Construct['resolveAll']>;

// 让 GFM 判定表头、对齐行和表尾。在它展开单元格之前，把超限表收成一个源码节点。
// micromark 用跨行事件对齐外层引用和列表，因此压缩时仍保留行界。
function budgetTables(events: Parameters<Resolver>[0]) {
	let write = 0;
	for (let i = 0; i < events.length; ) {
		const event = events[i] as (typeof events)[number];
		if (event[0] !== 'enter' || event[1].type !== ('tableHead' as Token)) {
			events[write++] = event;
			i++;
			continue;
		}
		let end = i + 1;
		let columns = 0;
		let rows = 1;
		while (end < events.length) {
			const [kind, token] = events[end++] as typeof event;
			if (kind === 'enter' && token.type === ('tableDelimiterFiller' as Token)) columns++;
			if (kind === 'exit' && token.type === ('tableHead' as Token)) break;
		}
		for (;;) {
			let next = end;
			while (events[next]?.[1].type === 'lineEnding' || events[next]?.[1].type === 'linePrefix')
				next++;
			if (events[next]?.[1].type !== ('tableRow' as Token)) break;
			rows++;
			while (events[next]?.[0] !== 'exit' || events[next]?.[1].type !== ('tableRow' as Token))
				next++;
			end = next + 1;
		}
		if (largeTable(rows, columns)) {
			const plain = {
				...event[1],
				type: 'plainTable' as Token,
				end: (events[end - 1] as typeof event)[1].end,
			};
			events[write++] = ['enter', plain, event[2]];
			for (let j = i + 1; j < end; j++) {
				const part = events[j] as typeof event;
				if (part[1].type === 'lineEnding') {
					part[1].type = 'plainTableBreak' as Token;
				}
				if (part[1].type === ('plainTableBreak' as Token)) events[write++] = part;
			}
			// 末行单独的退出事件会使 micromark 的跨块跳转回到自身。
			const tail = { type: 'plainTableTail' as Token, start: plain.end, end: plain.end };
			events[write++] = ['enter', tail, event[2]];
			events[write++] = ['exit', tail, event[2]];
			events[write++] = ['exit', plain, event[2]];
		} else {
			events.copyWithin(write, i, end);
			write += end - i;
		}
		i = end;
	}
	events.length = write;
}

export function remarkBudget(this: Processor, source: string) {
	const data = this.data();
	data.micromarkExtensions ??= [];
	const marks = data.micromarkExtensions;
	let lastLine = 0;
	let lastOffset = -1;
	let depth = 0;
	let candidates = 0;
	const label = /\[\^(?:\\[^\s]|[^\s[\]\\]){1,999}\]/y;
	const guard: Construct = {
		tokenize(_, __, no) {
			const point = this.now();
			return (code) => {
				if (this.parser.defined.length > limits.definitions)
					throw new OverBudget('definitions', point.line);
				if (code === 91) {
					label.lastIndex = point.offset;
					if (label.test(source) && ++candidates > limits.footnoteCandidates)
						throw new OverBudget('footnote-candidates', point.line);
				} else {
					if (lastLine !== point.line) {
						lastLine = point.line;
						lastOffset = -1;
						depth = 0;
					}
					if (point.offset > lastOffset) {
						lastOffset = point.offset;
						// 最后一个候选可能是分隔线等普通正文，精确的层数由语法树确认。
						if (++depth > limits.depth + 1) throw new OverBudget('depth', point.line);
					}
				}
				return no(code);
			};
		},
	};
	let steps = 0;
	// 强调符号与右方括号要往回找另一半，找不到就一直退到段首：一段里的符号越密，步数按平方涨。
	const scan: Construct = {
		tokenize(_, __, no) {
			steps += this.events.length;
			if (steps > limits.scanSteps) throw new OverBudget('marks', this.now().line);
			return no;
		},
	};
	const directiveDepth = new Map<number, number>();
	for (const extension of marks) {
		const directives = extension.flow?.[58];
		if (extension.flow && Array.isArray(directives)) {
			extension.flow[58] = directives.map((construct: Construct) => {
				if (!construct.concrete) return construct;
				const resolveAll: Resolver = (events, context) => {
					let level = 0;
					for (const [kind, token] of events) {
						if (token.type === ('directiveContainer' as Token)) {
							level = kind === 'enter' ? (directiveDepth.get(token.start.line) ?? 0) + 1 : 0;
							if (level > limits.depth) throw new OverBudget('depth', token.start.line);
						} else if (level && kind === 'enter' && token.type === 'chunkDocument')
							directiveDepth.set(token.start.line, level);
					}
					return construct.resolveAll?.(events, context) ?? events;
				};
				return { ...construct, resolveAll };
			});
		}
		const fallback = extension.flow?.null;
		if (!Array.isArray(fallback) || !extension.flow) continue;
		extension.flow.null = fallback.map((construct: Construct) => {
			if (construct.name !== 'table' || !construct.resolveAll) return construct;
			const resolve = construct.resolveAll;
			const resolveAll: Resolver = (events, context) => {
				budgetTables(events);
				return resolve(events, context);
			};
			return { ...construct, resolveAll };
		});
	}
	marks.push({
		document: Object.fromEntries(
			[...'>-+*0123456789'].map((marker) => [marker.charCodeAt(0), guard]),
		),
		text: { 42: scan, 91: guard, 93: scan, 95: scan, 126: scan },
		contentInitial: {
			91: {
				tokenize(_, __, no) {
					if (this.parser.defined.length > limits.definitions)
						throw new OverBudget('definitions', this.now().line);
					return no;
				},
			},
		},
	});
	data.fromMarkdownExtensions ??= [];
	data.fromMarkdownExtensions.push({
		enter: {
			plainTable(token) {
				this.enter({ type: 'plainTable', value: '' }, token);
			},
		},
		exit: {
			plainTable(token) {
				this.exit(token);
			},
		},
	});
	data.fromMarkdownExtensions.unshift({
		transforms: [
			(root) => {
				root.data ??= {};
				root.data.hasFootnotes = inspectBlocks(root);
			},
		],
	});
}

declare module 'mdast' {
	interface RootData {
		hasFootnotes?: boolean;
	}
}

/** 一段 HTML 之后的文字在第几层：之前是第 depth 层，多余的结束标签最多退回外面的 outer 层。 */
function tagDepth(html: string, depth: number, outer: number, line = 1) {
	for (const [, close] of html.matchAll(nestedTag)) {
		depth = close ? Math.max(outer, depth - 1) : depth + 1;
		if (depth > limits.depth) throw new OverBudget('depth', line);
	}
	return depth;
}

// 只计算能嵌套正文的容器层级，行内的强调、链接与 HTML 标签也算。普通段落、列表项和表格单元格不重复占用层数。
function inspectBlocks(root: Root) {
	const stack: { node: Nodes; depth: number }[] = [{ node: root, depth: 0 }];
	const notes = new Map<string, string>();
	let definitions = 0;
	let refs = 0;
	for (let entry = stack.pop(); entry; entry = stack.pop()) {
		const node = entry.node;
		if (node.type === 'link' || node.type === 'image' || node.type === 'definition') {
			node.url = node.url.replace(/^[a-z][a-z\d+.-]*:/i, (scheme) => scheme.toLowerCase());
		}
		const line = node.position?.start.line;
		let depth = entry.depth;
		switch (node.type) {
			case 'definition':
				if (++definitions > limits.definitions) throw new OverBudget('definitions', line);
				break;
			case 'footnoteReference':
			case 'footnoteDefinition': {
				if (node.type === 'footnoteReference' && ++refs > limits.footnoteRefs)
					throw new OverBudget('footnotes', line);
				const key = node.identifier.toUpperCase();
				if (!notes.has(key)) notes.set(key, String(notes.size + 1));
				node.identifier = notes.get(key) as string;
				if (node.type === 'footnoteDefinition') depth++;
				break;
			}
			case 'blockquote':
			case 'list':
			case 'containerDirective':
			case 'strong':
			case 'emphasis':
			case 'delete':
			case 'link':
			case 'linkReference':
				depth++;
				break;
		}
		if (depth > limits.depth) throw new OverBudget('depth', line);
		if ('children' in node) {
			let inner = depth;
			for (const child of node.children) {
				stack.push({ node: child, depth: inner });
				if (child.type === 'html')
					inner = tagDepth(child.value, inner, depth, child.position?.start.line);
			}
		}
	}
	return refs > 0;
}
