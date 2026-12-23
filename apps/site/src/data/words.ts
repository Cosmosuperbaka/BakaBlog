/**
 * 构建时就能定下来的折行信息：短文字的折行点直接写进 HTML，长西文词的断词点随页下发，
 * 读者不必下载整份断词模式。
 */
import { createHyphenator, phrases } from '@bakablog/typeset';
import { enUS } from '@bakablog/typeset/hyphens/en-us';

const entities: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;' };

/** 题名、摘要这类短文字在词与词之间放 <wbr>；外层要有 data-phrases，折行时才不拆词。 */
export function phrased(text: string) {
	return phrases(text)
		.map((part) => part.replace(/[&<>]/gu, (char) => entities[char] ?? char))
		.join('<wbr>');
}

const hyphenate = createHyphenator(enUS);
/** 只认全小写或首字母大写的词：缩写与驼峰标识符没有音节可断。 */
const word = /(?<![\p{L}\p{N}_-])\p{Script=Latin}\p{Ll}{5,}(?![\p{L}\p{N}_-])/gu;

/** 文字里可断的西文词，写成「hy-phen-ation ty-pog-ra-phy」。 */
export function hyphenated(text: string) {
	const words = new Set<string>();
	for (const [match] of text.matchAll(word)) {
		const key = match.toLowerCase(),
			points = hyphenate(key);
		if (points.length)
			words.add([0, ...points].map((from, i) => key.slice(from, points[i])).join('-'));
	}
	return [...words].join(' ');
}
