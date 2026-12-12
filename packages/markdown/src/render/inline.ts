import type { ElementContent as Child, Element, Text } from 'hast';
import { h } from 'hastscript';
import type { Literal } from 'mdast';
import { htmlFlow } from 'micromark-core-commonmark';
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

	// GFM 的裸地址会吃掉路径里的竖线。只在遮罩内把闭合符前的合法网址交给其链接处理器，
	// 闭合符和后续文字留给正常分词，保留后续强调、实体和其他行内写法。
	const prefix = /(?:https?:\/\/|www\.)(?:\\[^\s]|[^\s|\\<>]|\|(?!\|))+(?=\|\|)/iy;
	const spoilerLink: Construct = {
		tokenize(effects, ok, no) {
			if (!openSpoilers.has(this)) return no;
			const start = this.now().offset;
			prefix.lastIndex = start;
			const value = prefix.exec(source)?.[0];
			if (!value) return no;
			const www = /^www\./i.test(value);
			try {
				new URL(www ? `http://${value}` : value);
			} catch {
				return no;
			}
			const end = start + value.length;
			const context = this;
			const kind = (www ? 'literalAutolinkWww' : 'literalAutolinkHttp') as TokenType;
			const link = 'literalAutolink' as TokenType;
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
	data.micromarkExtensions.push({
		disable: { null: ['htmlFlow'] },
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
			72: spoilerLink,
			104: spoilerLink,
			87: spoilerLink,
			119: spoilerLink,
			61: delimiter,
			123: delimiter,
			124: delimiter,
			125: delimiter,
		},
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
