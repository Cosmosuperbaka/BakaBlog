import type { ElementContent as Child, Element, Text } from 'hast';
import { h } from 'hastscript';
import type { Literal, PhrasingContent, Root } from 'mdast';
import { htmlFlow } from 'micromark-core-commonmark';
import type { Processor } from 'unified';
import type { Point } from 'unist';
import { visit } from 'unist-util-visit';
import { addressEnd, bareAddresses, canStart } from '../address.ts';
import type { Construct, TokenType } from './syntax.ts';

declare module 'mdast' {
	interface RootContentMap {
		gardenDelimiter: Literal & { type: 'gardenDelimiter' };
	}
	interface PhrasingContentMap {
		gardenDelimiter: Literal & { type: 'gardenDelimiter' };
	}
}

const tokenType = 'gardenDelimiter' as TokenType;
const literalLine = 'literalDirectiveLine' as TokenType;

// 仅当 remark-directive 拒收了整行指令时兜底，保留坏属性中的反斜杠、引号与标记。
const rejectedDirective: Construct = {
	add: 'after',
	tokenize(effects, ok, no) {
		return first;
		function first(code: number | null) {
			effects.enter(literalLine);
			effects.consume(code);
			return second;
		}
		function second(code: number | null) {
			if (code !== 58) return no(code);
			effects.consume(code);
			return name;
		}
		function name(code: number | null): ReturnType<typeof ok> {
			if (code === 58) {
				effects.consume(code);
				return name;
			}
			if (code === null || !/[a-z]/i.test(String.fromCharCode(code))) return no(code);
			return rest(code);
		}
		function rest(code: number | null): ReturnType<typeof ok> {
			if (code === null || code <= -3) {
				effects.exit(literalLine);
				return ok(code);
			}
			effects.consume(code);
			return rest;
		}
	},
};
export function remarkMarks(this: Processor, source: string) {
	const openSpoilers = new WeakSet<object>();
	const delimiter: Construct = {
		tokenize(effects, ok, no) {
			const context = this;
			let first: number | null;
			return start;
			function start(code: number | null) {
				first = code;
				effects.enter(tokenType);
				effects.consume(code);
				if (code === 123 || code === 125) {
					effects.exit(tokenType);
					return ok;
				}
				return next;
			}
			function next(code: number | null) {
				if (code === first) effects.consume(code);
				else if (first === 61) return no(code);
				const token = effects.exit(tokenType);
				if (first === 124 && code === first) {
					const before = source[token.start.offset - 1] ?? ' ';
					const after = source[token.end.offset] ?? ' ';
					if (openSpoilers.has(context) && !/\s/u.test(before)) openSpoilers.delete(context);
					else if (!/\s/u.test(after)) openSpoilers.add(context);
				}
				return code === first ? ok : ok(code);
			}
		},
	};

	// 裸网址换成自己的规则，见 address.ts。方括号还没合上时不认：里面可能是一个链接的文字。
	const unlinked = new WeakSet<object>();
	const inBrackets = (events: readonly (readonly [unknown, { type: string }, unknown])[]) => {
		for (let i = events.length - 1; i >= 0; i--) {
			const token = events[i]?.[1] as { type: string; _balanced?: boolean };
			if ((token.type === 'labelLink' || token.type === 'labelImage') && !token._balanced)
				return true;
			if (unlinked.has(token)) break;
		}
		const last = events.at(-1)?.[1];
		if (last) unlinked.add(last);
		return false;
	};
	const address: Construct = {
		tokenize(effects, ok, no) {
			const context = this;
			const start = this.now().offset;
			const www = /w/i.test(source[start] as string);
			// 前一个字符以解析器给的为准：在引用里，源码上的前一个字符可能是引用标记。
			const before = this.previous && this.previous > 0 ? String.fromCodePoint(this.previous) : '';
			if (!canStart(before, www)) return no;
			const end = addressEnd(source, start, openSpoilers.has(this));
			if (end === -1 || inBrackets(this.events)) return no;
			const link = 'literalAutolink' as TokenType;
			const kind = (www ? 'literalAutolinkWww' : 'literalAutolinkHttp') as TokenType;
			return (code) => {
				effects.enter(link);
				effects.enter(kind);
				return consume(code);
			};
			function consume(code: number | null): ReturnType<typeof ok> {
				if (context.now().offset === end) {
					effects.exit(kind);
					effects.exit(link);
					return ok(code);
				}
				effects.consume(code);
				return consume;
			}
		},
	};
	const data = this.data();
	data.micromarkExtensions ??= [];
	// 指令只用单独成行的。行内的 `:名字[…]` 会把「参考:文档[这里](…)」里的链接拆坏。
	for (const extension of data.micromarkExtensions) delete extension.text?.[58];
	data.micromarkExtensions.push({
		disable: { null: ['htmlFlow', 'protocolAutolink', 'wwwAutolink'] },
		flow: {
			58: rejectedDirective,
			60: {
				...htmlFlow,
				name: 'gardenHtmlFlow',
				tokenize(effects, ok, no) {
					const tag = /<\/?(?:details|summary)(?=[\t\n\r />])/iy;
					tag.lastIndex = this.now().offset;
					if (this.interrupt && tag.test(source)) return no;
					return htmlFlow.tokenize.call(this, effects, ok, no);
				},
			},
		},
		text: {
			72: address,
			104: address,
			87: address,
			119: address,
			61: delimiter,
			123: delimiter,
			124: delimiter,
			125: delimiter,
		},
	});
	// GFM 解析完还会再找一遍网址补成链接，这一步也换成自己的规则。
	data.fromMarkdownExtensions = (data.fromMarkdownExtensions ?? [])
		.flat()
		.map((extension) =>
			extension.enter && 'literalAutolink' in extension.enter
				? { ...extension, transforms: [(root) => linkAddresses(root, source)] }
				: extension,
		);
	data.fromMarkdownExtensions.push({
		enter: {
			literalDirectiveLine(token) {
				this.enter({ type: 'leafDirective', name: '', children: [] }, token);
			},
			gardenDelimiter(token) {
				this.enter({ type: 'gardenDelimiter', value: this.sliceSerialize(token) }, token);
			},
		},
		exit: {
			literalDirectiveLine(token) {
				this.exit(token);
			},
			gardenDelimiter(token) {
				this.exit(token);
			},
		},
	});
}

/** 没合上的方括号里，裸网址在分词时放过了；解析完确认它不在链接里，再按同样的规则补上。 */
function linkAddresses(root: Root, source: string) {
	visit(root, (node, index, parent) => {
		if (node.type === 'link' || node.type === 'linkReference') return 'skip';
		if (node.type !== 'text' || !parent || index === undefined) return;
		const { value } = node;
		const found = bareAddresses(value);
		if (!found.length) return;
		// 文字里可能有转义，长度和源码对不上，所以位置按网址在源码里找。
		const raw = source.slice(node.position?.start.offset, node.position?.end.offset);
		let point = node.position?.start;
		let read = 0;
		const parts: PhrasingContent[] = [];
		/** 添一截，它在源码里到第 end 个字符为止；找不到时给 -1，从这里起都不带位置。 */
		const add = (part: PhrasingContent, end: number) => {
			parts.push(part);
			const start = point;
			point = start && end !== -1 ? advance(start, raw.slice(read, end)) : undefined;
			read = end;
			if (start && point) part.position = { start, end: point };
		};
		let last = 0;
		for (const { start, end, href } of found) {
			const address = value.slice(start, end);
			const at = point ? raw.indexOf(address, read) : -1;
			if (start > last) add({ type: 'text', value: value.slice(last, start) }, at);
			add(
				{ type: 'link', title: null, url: href, children: [{ type: 'text', value: address }] },
				at === -1 ? -1 : at + address.length,
			);
			last = end;
		}
		if (last < value.length) add({ type: 'text', value: value.slice(last) }, raw.length);
		parent.children.splice(index, 1, ...(parts as typeof parent.children));
		return index + parts.length;
	});
}

/** 从 from 起走过一段源码后到了哪里。 */
function advance(from: Point, passed: string): Point {
	const lines = passed.split(/\r\n?|\n/);
	const tail = (lines.at(-1) as string).length;
	return {
		line: from.line + lines.length - 1,
		column: lines.length > 1 ? tail + 1 : from.column + tail,
		offset: (from.offset ?? 0) + passed.length,
	};
}

export const text = (value: string): Text => ({ type: 'text', value });
export const isTag = <T extends string>(
	child: Child | undefined,
	tag: T,
): child is Element & { tagName: T } => child?.type === 'element' && child.tagName === tag;

function symbol(node: Child | undefined) {
	return isTag(node, 'md-delimiter') ? String(node.properties.symbol) : '';
}

/** 一段行内内容里的一项：是分隔符时给出符号，是文字时给出文字。 */
export interface Piece {
	symbol: string;
	text: string;
}

/**
 * 给高亮、遮罩与注音的分隔符配对：键是开头那个的下标，值是结尾的下标与注音竖线的下标（没有就是 -1）。
 * 落单的不在其中，按普通文字显示。
 */
export function pairMarks(pieces: readonly Piece[]) {
	const open = new Map<string, number>();
	const pairs = new Map<number, { end: number; bar: number }>();
	let bar = -1;
	for (const [i, { symbol: token }] of pieces.entries()) {
		if (!token) continue;
		const before = pieces[i - 1];
		const after = pieces[i + 1];
		const canClose = before && !/\s$/u.test(before.text);
		const canOpen = after && !/^\s/u.test(after.text);
		const key = token === '}' ? '{' : token;
		const start = open.get(key);
		if (token === '|') {
			if (open.has('{') && bar === -1) bar = i;
		} else if (
			token !== '{' &&
			start !== undefined &&
			canClose &&
			i > start + 1 &&
			(token !== '}' || (bar > start + 1 && bar < i - 1))
		) {
			pairs.set(start, { end: i, bar: token === '}' ? bar : -1 });
			for (const [kind, index] of open) if (index >= start) open.delete(kind);
		} else if (canOpen && token !== '}') {
			open.set(key, i);
			if (token === '{') bar = -1;
		}
	}
	return pairs;
}

export function resolveMarks(children: Child[]): Child[] {
	if (!children.some(symbol)) return children;
	const pairs = pairMarks(
		children.map((child) => ({
			symbol: symbol(child),
			text: child.type === 'text' ? child.value : '',
		})),
	);
	function build(start: number, end: number): Child[] {
		const out: Child[] = [];
		for (let i = start; i < end; i++) {
			const node = children[i] as Child;
			const token = symbol(node);
			const pair = pairs.get(i);
			if (!pair || pair.end >= end) {
				out.push(token ? text(token) : node);
				continue;
			}
			if (token === '{') {
				out.push(
					h(
						'ruby',
						build(i + 1, pair.bar),
						h('rp', '（'),
						h('rt', build(pair.bar + 1, pair.end)),
						h('rp', '）'),
					),
				);
			} else {
				const body = build(i + 1, pair.end);
				out.push(token === '==' ? h('mark', body) : h('span.md-spoiler', { tabIndex: 0 }, body));
			}
			i = pair.end;
		}
		return out;
	}
	return build(0, children.length);
}

export const graphemes = new Intl.Segmenter(undefined, { granularity: 'grapheme' });
const cjk =
	/(?=[\p{L}\p{N}])[\p{Script_Extensions=Han}\p{Script_Extensions=Hiragana}\p{Script_Extensions=Katakana}\p{Script_Extensions=Hangul}]|(?=[\u3000-\u303f\uff01-\uff60])[\p{P}\p{S}]/u;

// 只看边界字素的基字符。软换行还接受写法说明中点名的标点。
export function cjkBoundary(cluster: string | undefined, soft: boolean) {
	const base = /[^\p{M}]/u.exec(cluster ?? '')?.[0] ?? '';
	return cjk.test(base) || (soft && /[・·‧—‘’“”…]/u.test(base));
}

// 把格式跨行的部分也分到各行，诗行和引文出处都需要保留原有的行内结构。
export function splitLines(children: Child[]): Child[][] {
	const lines: Child[][] = [[]];
	let line = lines[0] as Child[];
	function nextLine() {
		line = [];
		lines.push(line);
	}
	for (const child of children) {
		if (child.type === 'text' && /[\r\n]/.test(child.value)) {
			const parts = child.value.split(/\r\n?|\n/);
			for (const [index, part] of parts.entries()) {
				if (index) nextLine();
				if (part) line.push(text(part));
			}
		} else if (isTag(child, 'br')) {
			nextLine();
		} else if (child.type === 'element' && child.children.length && child.tagName !== 'code') {
			for (const [index, parts] of splitLines(child.children).entries()) {
				if (index) nextLine();
				line.push({ ...child, children: parts });
			}
		} else line.push(child);
	}
	return lines;
}

export function foldLines(children: Child[]) {
	const leaves: Array<Text | string> = [];
	function collect(nodes: Child[]) {
		for (const node of nodes) {
			if (node.type === 'text') {
				if (node.value) leaves.push(node);
			} else if (
				node.type === 'element' &&
				!['br', 'img'].includes(node.tagName) &&
				node.properties.dataSlot === undefined &&
				node.tagName !== 'code' &&
				String(node.properties.className) !== 'md-literal'
			)
				collect(node.children);
			else if (isTag(node, 'code') && node.children[0]?.type === 'text')
				leaves.push(node.children[0].value);
			else if (node.type !== 'raw') leaves.push(' ');
		}
	}
	collect(children);
	if (!leaves.some((leaf) => typeof leaf !== 'string' && /[\r\n]/.test(leaf.value))) return;
	const values = leaves.map((leaf) => (typeof leaf === 'string' ? leaf : leaf.value));
	const segments = graphemes.segment(values.join(''));
	let start = 0;
	for (const leaf of leaves) {
		if (typeof leaf === 'string') {
			start += leaf.length;
			continue;
		}
		const original = leaf.value;
		leaf.value = original.replace(/\r\n?|\n/g, (match, offset: number) => {
			const index = start + offset;
			return cjkBoundary(segments.containing(index - 1)?.segment, true) &&
				cjkBoundary(segments.containing(index + match.length)?.segment, true)
				? ''
				: ' ';
		});
		start += original.length;
	}
}
