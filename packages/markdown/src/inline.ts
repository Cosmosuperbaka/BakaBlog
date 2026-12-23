import { bareAddresses } from './address.ts';

/**
 * 一行之内的行内结构扫描，供字数统计与发布前检查共用。
 * 正文长度由契约限制，但一行可以很长；这里的每个函数都只扫一遍，
 * 不用「从每个起点各找一次闭合符号」的正则，畸形输入也不会成倍变慢。
 */

/** 对每个位置，给出从它起（含自身）第一个 char 的位置；没有则为 -1。 */
function nextOf(text: string, char: string): Int32Array {
	const next = new Int32Array(text.length + 2).fill(-1);
	for (let i = text.length - 1; i >= 0; i--) {
		next[i] = text[i] === char ? i : (next[i + 1] as number);
	}
	return next;
}

/** 把 [start, end) 这些区间从 text 里挖掉，各换成一个空格。区间须按位置升序且互不重叠。 */
function blank(text: string, ranges: ReadonlyArray<readonly [number, number]>): string {
	if (ranges.length === 0) return text;
	let out = '';
	let last = 0;
	for (const [start, end] of ranges) {
		out += `${text.slice(last, start)} `;
		last = end;
	}
	return out + text.slice(last);
}

/** 行内代码：一串反引号开头，到下一串同样长度的反引号为止。 */
function codeSpans(text: string): Array<[number, number]> {
	const runs: Array<{ start: number; length: number }> = [];
	for (let i = 0; i < text.length; i++) {
		if (text[i] !== '`') continue;
		const start = i;
		while (text[i + 1] === '`') i++;
		runs.push({ start, length: i - start + 1 });
	}
	// 从右往左记下「右边最近的同长度反引号串」，配对时不必回头再找。
	const nextSame = new Array<number>(runs.length).fill(-1);
	const seen = new Map<number, number>();
	for (let k = runs.length - 1; k >= 0; k--) {
		const { length } = runs[k] as { length: number };
		nextSame[k] = seen.get(length) ?? -1;
		seen.set(length, k);
	}
	const spans: Array<[number, number]> = [];
	for (let k = 0; k < runs.length; k++) {
		const close = nextSame[k] as number;
		if (close === -1) continue;
		const open = runs[k] as { start: number };
		const end = runs[close] as { start: number; length: number };
		spans.push([open.start, end.start + end.length]);
		k = close;
	}
	return spans;
}

/** 行内公式：`$$…$$` 与 `$…$`，中间不含 `$`。金额一类的写法（`$5`、`5$`）不算。 */
function mathSpans(text: string): Array<[number, number]> {
	const dollar = nextOf(text, '$');
	const spans: Array<[number, number]> = [];
	let i = dollar[0] as number;
	while (i !== -1) {
		if (text[i + 1] === '$') {
			const close = dollar[i + 2] as number;
			if (close !== -1 && text[close + 1] === '$') {
				spans.push([i, close + 2]);
				i = dollar[close + 2] as number;
			} else {
				i = dollar[i + 2] as number;
			}
			continue;
		}
		const close = dollar[i + 1] as number;
		const before = i > 0 ? (text[i - 1] as string) : '';
		const opens =
			!/[\\$\w]/.test(before) && i + 1 < text.length && !/\s/.test(text[i + 1] as string);
		if (
			opens &&
			close !== -1 &&
			!/\s/.test(text[close - 1] as string) &&
			!/\d/.test(text[close + 1] ?? '')
		) {
			spans.push([i, close + 1]);
			i = dollar[close + 1] as number;
		} else {
			i = dollar[i + 1] as number;
		}
	}
	return spans;
}

/** 去掉一行里的行内代码与行内公式，留下要当作文字看待的部分。 */
export function stripInlineVerbatim(text: string): string {
	const withoutCode = blank(text, codeSpans(text));
	return blank(withoutCode, mathSpans(withoutCode));
}

/** 一处行内链接或图片：`[文字](地址 "标题")`。 */
export interface InlineLink {
	image: boolean;
	/** 方括号里的文字；图片的替代文字。 */
	label: string;
	/** 地址；写成 `[文字]()` 时是空串。 */
	target: string;
	/** 在这一行里的范围，含图片前面的感叹号，end 不含。 */
	start: number;
	end: number;
}

/** 找出一行里的行内链接与图片，按出现顺序返回。 */
export function inlineLinks(text: string): InlineLink[] {
	const bracket = nextOf(text, ']');
	const paren = nextOf(text, ')');
	const links: InlineLink[] = [];
	const target = (start: number, end: number) =>
		/^\s*([^\s]+)/.exec(text.slice(start, end))?.[1] ?? '';
	let i = 0;
	while (i < text.length) {
		// 「[![图](地址)](链接)」的外层方括号先放过，让里面的图片成形；外层的地址在下面补上。
		if (text[i] !== '[' || (text[i + 1] === '!' && text[i + 2] === '[')) {
			i++;
			continue;
		}
		const close = bracket[i + 1] as number;
		if (close === -1) break;
		if (text[close + 1] !== '(') {
			i++;
			continue;
		}
		const end = paren[close + 2] as number;
		if (end === -1) break;
		const image = i > 0 && text[i - 1] === '!';
		links.push({
			image,
			label: text.slice(i + 1, close),
			target: target(close + 2, end),
			start: image ? i - 1 : i,
			end: end + 1,
		});
		i = end + 1;
		if (image && text[i] === ']' && text[i + 1] === '(') {
			const outer = paren[i + 2] as number;
			if (outer === -1) break;
			links.push({
				image: false,
				label: '',
				target: target(i + 2, outer),
				start: i,
				end: outer + 1,
			});
			i = outer + 1;
		}
	}
	return links;
}

/** 去掉 HTML 标签（`<…>`），各换成一个空格。 */
export function stripTags(text: string): string {
	const gt = nextOf(text, '>');
	const ranges: Array<[number, number]> = [];
	let i = 0;
	while (i < text.length) {
		if (text[i] !== '<' || text[i + 1] === '>') {
			i++;
			continue;
		}
		const close = gt[i + 1] as number;
		if (close === -1) break;
		ranges.push([i, close + 1]);
		i = close + 1;
	}
	return blank(text, ranges);
}

/**
 * 一行里要当作文字看待的内容：链接留下方括号里的文字，图片留下替代文字（两边各补一个空格），
 * 标签与裸网址去掉。传入的应当是已经去掉行内代码与公式的文本。
 */
export function inlineText(source: string, links: readonly InlineLink[]): string {
	let text = '';
	let last = 0;
	for (const link of links) {
		text += source.slice(last, link.start) + (link.image ? ` ${link.label} ` : link.label);
		last = link.end;
	}
	const plain = stripTags(text + source.slice(last));
	return blank(
		plain,
		bareAddresses(plain).map(({ start, end }) => [start, end] as const),
	);
}
