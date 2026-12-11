/** 正文的一行，带上它是否处在原样输出的块里。 */
export interface SourceLine {
	/** 行号，从 1 起。 */
	number: number;
	text: string;
	/** 在围栏代码或块级公式里；这些行不算正文，也不做文字检查。 */
	verbatim: boolean;
}

/** 按行切开 Markdown，并标出围栏代码与块级公式。没有闭合的围栏一直延续到文末。 */
export function sourceLines(markdown: string): SourceLine[] {
	const lines: SourceLine[] = [];
	let fence: { char: string; length: number } | null = null;
	let math = false;
	for (const [index, text] of markdown.split(/\r?\n/).entries()) {
		const number = index + 1;
		if (fence) {
			const close = /^ {0,3}(`{3,}|~{3,})\s*$/.exec(text)?.[1];
			if (close && close.charAt(0) === fence.char && close.length >= fence.length) fence = null;
			lines.push({ number, text, verbatim: true });
			continue;
		}
		if (math) {
			if (/^\s*\$\$\s*$/.test(text)) math = false;
			lines.push({ number, text, verbatim: true });
			continue;
		}
		const open = /^ {0,3}(`{3,}|~{3,})/.exec(text)?.[1];
		if (open) {
			fence = { char: open.charAt(0), length: open.length };
			lines.push({ number, text, verbatim: true });
			continue;
		}
		if (/^\s*\$\$\s*$/.test(text)) {
			math = true;
			lines.push({ number, text, verbatim: true });
			continue;
		}
		lines.push({ number, text, verbatim: false });
	}
	return lines;
}

/** 去掉一行里的行内代码与行内公式，留下要当作文字看待的部分。 */
export function stripInlineVerbatim(text: string): string {
	return text
		.replace(/(`+)[^`]*?\1/g, ' ')
		.replace(/\$\$[^$]*\$\$/g, ' ')
		.replace(/(?<![\\$\w])\$(?!\s)[^$]*?(?<!\s)\$(?!\d)/g, ' ');
}
