/**
 * 公式的认法，换掉 remark-math 自带的两个分词器，语法树节点仍由它生成。
 *
 * - 块级：从行首的 `$$` 到下一个行末的 `$$`，写成一行还是几行都行，内容可以紧跟着定界符写。
 *   找不到结尾时不算公式，不会把后文都吞进去。
 * - 行内：单个 `$` 也是货币符号，要像公式才算，见 isFormula。
 */
import type { Processor } from 'unified';
import { type Construct, isLineEnd, isSpace, type State, type TokenType } from './syntax.ts';

const dollar = 36;
const token = (name: string) => name as TokenType;

/** 一串 `$`。反斜杠后面的是普通字符，不算在内。 */
interface Run {
	start: number;
	size: number;
	/** 后面第一串同样长的。 */
	same?: Run | undefined;
	/** 后面第一串两个以上的。 */
	block?: Run | undefined;
}

function dollarRuns(source: string) {
	const runs = [...source.matchAll(/\\[\s\S]|\$+/g)]
		.filter(([text]) => text.startsWith('$'))
		.map(({ index, 0: text }): Run => ({ start: index, size: text.length }));
	const seen = new Map<number, Run>();
	let block: Run | undefined;
	for (const run of runs.toReversed()) {
		run.same = seen.get(run.size);
		run.block = block;
		seen.set(run.size, run);
		if (run.size > 1) block = run;
	}
	return new Map(runs.map((run) => [run.start, run]));
}

/**
 * 一对单个的 `$` 之间是不是公式。两头要贴着内容，结尾后面不接数字，这样「从 $5 涨到 $10」不算；
 * 开头前面是数字的（花了 20$，又花了 30$）只认字母、命令与上下标；花括号外有中文标点的也不算。
 */
function isFormula(source: string, open: number, close: number) {
	const first = source[open + 1] as string;
	if (/\s/.test(first) || /\s/.test(source[close - 1] as string)) return false;
	if (/\d/.test(source[close + 1] ?? '')) return false;
	if (/\d/.test(source[open - 1] ?? '') && !/[a-z\\^_{]/i.test(first)) return false;
	let depth = 0;
	for (let i = open + 1; i < close; i++) {
		const char = source[i] as string;
		if (char === '{') depth++;
		else if (char === '}') depth--;
		else if (depth <= 0 && '、。，：；？！（）「」『』【】《》'.includes(char)) return false;
	}
	return true;
}

/** 块级公式的内容到哪里、结尾的 `$$` 在哪里。 */
function blockRange(source: string, open: Run) {
	const close = open.block;
	if (open.size < 2 || !close) return;
	const start = open.start + open.size;
	const inside = source.slice(start, close.start);
	// 内容接着 `$$` 写时，中间空了行就不是一个公式了。
	if (/^[ \t]*[^ \t\r\n]/.test(inside) && /(?:\r\n|\r(?!\n)|\n)[ \t>]*[\r\n]/.test(inside)) return;
	const after = /[ \t]*(?:[\r\n]|$)/y;
	after.lastIndex = close.start + close.size;
	if (!after.test(source)) return;
	let end = close.start;
	while (' \t\r\n'.includes(source[end - 1] as string)) end--;
	return { end, close: close.start };
}

const nextLine: Construct = {
	partial: true,
	tokenize(effects, ok, no) {
		return (code) => {
			effects.enter('lineEnding');
			effects.consume(code);
			effects.exit('lineEnding');
			// 引用里少写了 `>` 的行不属于这个公式。
			return (next) => (this.parser.lazy[this.now().line] ? no(next) : ok(next));
		};
	},
};

export function remarkFormulas(this: Processor, source: string) {
	const runs = dollarRuns(source);

	const block: Construct = {
		name: 'mathFlow',
		concrete: true,
		tokenize(effects, ok, no) {
			const run = runs.get(this.now().offset);
			const range = run && blockRange(source, run);
			if (!range) return no;
			const offset = () => this.now().offset;
			return (code) => {
				effects.enter(token('mathFlow'));
				return fence(this.interrupt ? ok : space(line))(code);
			};
			function fence(next: State): State {
				return (code) => {
					effects.enter(token('mathFlowFence'));
					effects.enter(token('mathFlowFenceSequence'));
					return sequence(code);
				};
				function sequence(code: number | null): State | undefined {
					if (code === dollar) {
						effects.consume(code);
						return sequence;
					}
					effects.exit(token('mathFlowFenceSequence'));
					effects.exit(token('mathFlowFence'));
					return next(code);
				}
			}
			function space(next: State): State {
				return (code) => {
					if (!isSpace(code)) return next(code);
					effects.enter('whitespace');
					return more(code);
				};
				function more(code: number | null): State | undefined {
					if (isSpace(code)) {
						effects.consume(code);
						return more;
					}
					effects.exit('whitespace');
					return next(code);
				}
			}
			function line(code: number | null): State | undefined {
				if (offset() >= (range?.close ?? 0)) return fence(space(done))(code);
				if (code === null) return done(code);
				if (isLineEnd(code)) return effects.attempt(nextLine, line, done)(code);
				if (offset() >= (range?.end ?? 0)) return space(line)(code);
				effects.enter(token('mathFlowValue'));
				return value(code);
			}
			function value(code: number | null): State | undefined {
				if (code === null || isLineEnd(code) || offset() >= (range?.end ?? 0)) {
					effects.exit(token('mathFlowValue'));
					return line(code);
				}
				effects.consume(code);
				return value;
			}
			function done(code: number | null) {
				effects.exit(token('mathFlow'));
				return ok(code);
			}
		},
	};

	const inline: Construct = {
		name: 'mathText',
		tokenize(effects, ok, no) {
			const run = runs.get(this.now().offset);
			const close = run?.same?.start;
			if (!run || close === undefined) return no;
			if (run.size === 1 && !isFormula(source, run.start, close)) return no;
			const offset = () => this.now().offset;
			return (code) => {
				effects.enter(token('mathText'));
				return sequence(between)(code);
			};
			function sequence(next: State): State {
				return (code) => {
					effects.enter(token('mathTextSequence'));
					return more(code);
				};
				function more(code: number | null): State | undefined {
					if (code === dollar) {
						effects.consume(code);
						return more;
					}
					effects.exit(token('mathTextSequence'));
					return next(code);
				}
			}
			function between(code: number | null): State | undefined {
				// 结尾那串在这一段之外。
				if (code === null) return no(code);
				if (offset() >= (close as number)) return sequence(done)(code);
				if (isLineEnd(code)) {
					effects.enter('lineEnding');
					effects.consume(code);
					effects.exit('lineEnding');
					return between;
				}
				effects.enter(token('mathTextData'));
				return data(code);
			}
			function data(code: number | null): State | undefined {
				if (code === null || isLineEnd(code) || offset() >= (close as number)) {
					effects.exit(token('mathTextData'));
					return between(code);
				}
				effects.consume(code);
				return data;
			}
			function done(code: number | null) {
				effects.exit(token('mathText'));
				return ok(code);
			}
		},
	};

	for (const { flow, text } of this.data().micromarkExtensions ?? []) {
		if (flow?.[dollar]) flow[dollar] = block;
		if (text?.[dollar]) text[dollar] = inline;
	}
}
