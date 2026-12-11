import type { ElementContent as Child, Element, Text } from 'hast';
import { h } from 'hastscript';
import type { Literal } from 'mdast';
import type { Data, Processor } from 'unified';

declare module 'mdast' {
	interface RootContentMap {
		gardenDelimiter: Literal & { type: 'gardenDelimiter' };
	}
	interface PhrasingContentMap {
		gardenDelimiter: Literal & { type: 'gardenDelimiter' };
	}
}

type Extension = NonNullable<Data['micromarkExtensions']>[number];
type Construct = NonNullable<Exclude<NonNullable<Extension['text']>[number], readonly unknown[]>>;
// remark 暴露了分词器接口，但上游的词类注册表来自它的私有依赖。
type TokenType = Parameters<Parameters<Construct['tokenize']>[0]['enter']>[0];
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
const delimiter: Construct = {
	tokenize(effects, ok, no) {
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
			effects.exit(tokenType);
			return code === first ? ok : ok(code);
		}
	},
};

// 在分词时识别定界符，转义、实体、代码和公式中的同形字符都只会成为普通内容。
export function remarkMarks(this: Processor) {
	const data = this.data();
	data.micromarkExtensions ??= [];
	data.micromarkExtensions.push({
		flow: { 58: rejectedDirective },
		text: { 61: delimiter, 123: delimiter, 124: delimiter, 125: delimiter },
	});
	data.fromMarkdownExtensions ??= [];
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

export const text = (value: string): Text => ({ type: 'text', value });
export const isTag = <T extends string>(
	child: Child | undefined,
	tag: T,
): child is Element & { tagName: T } => child?.type === 'element' && child.tagName === tag;

function symbol(node: Child | undefined) {
	return isTag(node, 'md-delimiter') ? String(node.properties.symbol) : '';
}

export function resolveMarks(children: Child[]): Child[] {
	if (!children.some(symbol)) return children;
	const open = new Map<string, number>();
	const pairs = new Map<number, { end: number; bar: number }>();
	let bar = -1;
	for (const [i, child] of children.entries()) {
		const token = symbol(child);
		if (!token) continue;
		const before = children[i - 1];
		const after = children[i + 1];
		const canClose = before && !(before.type === 'text' && /\s$/u.test(before.value));
		const canOpen = after && !(after.type === 'text' && /^\s/u.test(after.value));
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
			pairs.set(start, { end: i, bar });
			for (const [kind, index] of open) if (index >= start) open.delete(kind);
		} else if (canOpen && token !== '}') {
			open.set(key, i);
			if (token === '{') bar = -1;
		}
	}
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

const cjk =
	/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}\u3000-\u303f\uff01-\uff60\u2014\u2018-\u201d\u2026]/u;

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
			if (node.type === 'text') leaves.push(node);
			else if (node.type === 'element' && node.children.length && node.tagName !== 'code')
				collect(node.children);
			else if (node.type !== 'raw') leaves.push(' ');
		}
	}
	collect(children);
	const value = (leaf: Text | string | undefined) =>
		typeof leaf === 'string' ? leaf : (leaf?.value ?? '');
	for (const [i, leaf] of leaves.entries()) {
		if (typeof leaf === 'string' || !/[\n\r]/.test(leaf.value)) continue;
		leaf.value = leaf.value.replace(/\r\n?|\n/g, (match: string, offset: number, input: string) => {
			const left = offset
				? input.slice(Math.max(0, offset - 2), offset)
				: value(leaves[i - 1]).slice(-2);
			const right =
				input.slice(offset + match.length, offset + match.length + 2) ||
				value(leaves[i + 1]).slice(0, 2);
			return cjk.test(Array.from(left).at(-1) ?? '') && cjk.test(Array.from(right)[0] ?? '')
				? ''
				: ' ';
		});
	}
}
