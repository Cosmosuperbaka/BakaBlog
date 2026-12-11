import type { TextStats } from '@bakablog/contract';
import { sourceLines, stripInlineVerbatim } from './lines.ts';

const CJK = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/gu;
const WORD = /[\p{L}\p{N}]+(?:['’.-][\p{L}\p{N}]+)*/gu;
const IMAGE = /!\[([^\]]*)\]\([^)]*\)/g;

/** 每分钟的阅读字数；中文读者读散文与技术文的常见速度都落在这附近。 */
const WORDS_PER_MINUTE = 400;

/**
 * 正文统计。汉字（含假名、谚文）按字计，西文与数字按词计；
 * 代码、公式、链接地址与 HTML 标签不计入字数。
 */
export function measureText(markdown: string): TextStats {
	let words = 0;
	let images = 0;
	for (const line of sourceLines(markdown)) {
		if (line.verbatim) continue;
		const source = stripInlineVerbatim(line.text);
		images += source.match(IMAGE)?.length ?? 0;
		const text = source
			.replace(IMAGE, ' $1 ')
			.replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
			.replace(/<[^>]+>/g, ' ')
			.replace(/https?:\/\/\S+/g, ' ');
		words += text.match(CJK)?.length ?? 0;
		words += text.replace(CJK, ' ').match(WORD)?.length ?? 0;
	}
	return { words, readingMinutes: Math.max(1, Math.round(words / WORDS_PER_MINUTE)), images };
}
