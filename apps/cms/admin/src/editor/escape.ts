import { bareAddresses } from '@bakablog/markdown/address';

/**
 * 把普通文字写进 Markdown 时要加哪些反斜杠。只转义此处真会被读成写法的字符，
 * 源码里、Agent 读到的都尽量是原来的字。
 */

/** 整段文字恰好是一个裸网址或邮箱时，给出它会指向的地址。 */
export function autolink(text: string) {
	const [first] = bareAddresses(text);
	return first?.start === 0 && first.end === text.length ? first.href : null;
}

/** 能写成 `<地址>` 的链接：字就是地址，里面没有空白与尖括号。 */
export function angled(text: string, href: string) {
	return (
		(href === text && /^https?:\/\/[^\s<>]+$/.test(text)) ||
		(href === `mailto:${text}` && /^[\w.+-]+@[a-z\d]+(?:[-.][a-z\d]+)*$/i.test(text))
	);
}

/** 反斜杠加在匹配之前。 */
const anywhere = [
	/\\(?=[!-/:-@[-`{-~]|\n|$)/g,
	/[`$[{]/g,
	/\*(?=\S|$)|(?<=\S|^)\*/g,
	// 词中间的下划线不成强调。
	/_(?![\p{L}\p{N}])|(?<![\p{L}\p{N}])_/gu,
	/~(?=\S|$)|(?<=\S|^)~/g,
	/<(?=[a-z/!?])/gi,
	/=(?==)|\|(?=\|)/g,
	/&(?=#\d{1,7};|#x[\da-f]{1,6};|[a-z][a-z\d]*;)/gi,
	// 后面接着链接时，感叹号会把它变成图片。
	/!(?=\[|$)/g,
];
const lineStart = [
	/(?<=^[ \t]*)(?:#{1,6}(?=\s|$)|>|[+-](?=\s|$)|=(?=[ \t=]*$)|:(?=:))/gm,
	/(?<=^[ \t]*\d{1,9})[.)](?=\s|$)/gm,
	// 分隔线、标题的下划线与表格的分隔行。
	/(?<=^[ \t]*)[|:-](?=[ \t|:-]*$)/gm,
];

export interface Place {
	/** 这段文字从一行的开头写起。 */
	atLineStart?: boolean;
	/** 写在方括号里：右方括号会提前结束它，网址也不会自动成为链接。 */
	inBrackets?: boolean;
}

/** 裸网址里面一个字符都不能转义，多一个反斜杠就是另一个地址。 */
export function escapeText(text: string, { atLineStart = false, inBrackets = false }: Place = {}) {
	const addresses = inBrackets ? [] : bareAddresses(text);
	const slashes = new Set<number>();
	const mark = (pattern: RegExp, from = 0) => {
		for (const { index } of text.matchAll(pattern))
			if (index >= from && !addresses.some(({ start, end }) => index >= start && index < end))
				slashes.add(index);
	};
	for (const pattern of anywhere) mark(pattern);
	if (inBrackets) mark(/\]/g);
	const newline = text.indexOf('\n');
	const from = atLineStart ? 0 : newline < 0 ? text.length : newline;
	for (const pattern of lineStart) mark(pattern, from);
	if (!slashes.size) return text;
	return Array.from({ length: text.length }, (_, index) =>
		slashes.has(index) ? `\\${text[index]}` : text[index],
	).join('');
}

/** 裸网址会把紧跟着的写法一起吞掉。这里连同网址写成完整的链接，与后面的隔开。 */
export function wrapAddresses(text: string, place: Place = {}) {
	if (place.inBrackets) return escapeText(text, place);
	let out = '';
	let last = 0;
	const plain = (end: number) => {
		const atLineStart = last === 0 ? !!place.atLineStart : out.endsWith('\n');
		// 加了反斜杠以后，原本不算网址的字可能又成了网址。
		out += escapeText(text.slice(last, end), { atLineStart }).replace(
			/(?<=www)\.|(?<=https?):(?=\/\/)|(?<=[\w.+-])@(?=\w)/gi,
			'\\$&',
		);
		last = end;
	};
	for (const { start, end, href } of bareAddresses(text)) {
		plain(start);
		const value = text.slice(start, end);
		out += angled(value, href)
			? `<${value}>`
			: `[${escapeText(value, { inBrackets: true })}](${destination(href)})`;
		last = end;
	}
	plain(text.length);
	return out;
}

const entity = /&(?=#\d{1,7};|#x[\da-f]{1,6};|[a-z][a-z\d]*;)/gi;

/** 链接与图片的地址。 */
export function destination(url: string) {
	const text = url.replace(/\\(?=[!-/:-@[-`{-~]|$)/g, '\\\\').replace(entity, '\\&');
	return /^$|[\s()<>]/.test(text) ? `<${text.replace(/[<>]/g, '\\$&')}>` : text;
}

/** 最长的一串反引号有几个。 */
export const longestRun = (text: string) =>
	Math.max(0, ...(text.match(/`+/g) ?? []).map((run) => run.length));

/** 行内代码。外面的反引号要比里面的长。 */
export function codeSpan(text: string) {
	const fence = '`'.repeat(longestRun(text) + 1);
	const pad = /^`|`$/.test(text) || (/^ .* $/.test(text) && text.trim()) ? ' ' : '';
	return text && fence + pad + text + pad + fence;
}

/** 写在双引号里的说明文字。 */
export const quoted = (text: string) =>
	`"${text.replace(/\\(?=[!-/:-@[-`{-~]|$)|"/g, '\\$&').replace(entity, '\\&')}"`;
