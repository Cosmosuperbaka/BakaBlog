import { readFileSync } from 'node:fs';
import {
	CLOSING,
	FULL_WIDTH_BY_FEATURE,
	MIDDLE_DOT,
	OPENING,
	PAUSE,
	STOP,
	UNBREAKABLE_PAIR,
} from '@bakablog/typeset/punctuation';
import type { Face } from './faces.ts';

// 这些控制与格式字符由文本布局处理，无需从字体请求字形。
const ignoredGlyphRanges = [
	[0x0000, 0x001f],
	[0x007f, 0x009f],
	[0x00ad, 0x00ad],
	[0x200b, 0x200f],
	[0x2028, 0x202e],
	[0x2060, 0x2064],
	[0xfeff, 0xfeff],
] as const;

export function includesIgnoredCodePoint(first: number, last = first) {
	return ignoredGlyphRanges.some(([start, end]) => first <= end && last >= start);
}

function range(first: number, last: number) {
	return Array.from({ length: last - first + 1 }, (_, i) => String.fromCodePoint(first + i)).join(
		'',
	);
}
export const baseChars =
	range(0x20, 0x7e) +
	range(0xa0, 0xbf) +
	'‐‑‒–―†‡•‰′″‹›※€℃℉№™←↑→↓↔⇒' +
	range(0x2460, 0x2473) +
	range(0x3000, 0x301f) +
	range(0xff01, 0xff60) +
	range(0xffe0, 0xffe6) +
	OPENING +
	CLOSING +
	PAUSE +
	STOP +
	FULL_WIDTH_BY_FEATURE +
	MIDDLE_DOT +
	UNBREAKABLE_PAIR;

// 选择符本身通常没有独立字形，须与每片的基字一并交给 HarfBuzz 才能保留 cmap 格式 14。
export const selectors = [
	range(0xfe00, 0xfe0f),
	range(0xe0100, 0xe01ef),
	range(0x180b, 0x180d),
	'\u180f',
].join('');
export function points(text: string) {
	const codePoints = new Set<number>();
	for (const char of text) {
		const cp = char.codePointAt(0) as number;
		if (!includesIgnoredCodePoint(cp)) codePoints.add(cp);
	}
	return [...codePoints].sort((a, b) => a - b);
}
export function unicodeRange(sorted: readonly number[], compact = false) {
	const first = sorted[0];
	const last = sorted.at(-1);
	if (compact && first !== undefined && last !== undefined && first !== last)
		return `U+${first.toString(16)}-${last.toString(16)}`;
	const hex = (n: number) => n.toString(16).toUpperCase();
	const ranges: string[] = [];
	for (let i = 0; i < sorted.length; i++) {
		const start = sorted[i] as number;
		let end = start;
		while (sorted[i + 1] === end + 1) {
			end++;
			i++;
		}
		ranges.push(`U+${hex(start)}${end === start ? '' : `-${hex(end)}`}`);
	}
	return ranges.join(',');
}
function charset(file: string) {
	return Array.from(
		readFileSync(new URL(`./data/${file}.txt`, import.meta.url), 'utf8').replace(/\s/gu, ''),
	);
}
export const common = charset('common');
const ranks = new Map<string, number>();
const basic = new Set(points(baseChars));
for (const [tier, chars] of [
	common.slice(0, 2500),
	common.slice(2500),
	charset('standard'),
].entries()) {
	for (const ch of chars) if (!ranks.has(ch)) ranks.set(ch, tier + 1);
}
/** 层内保持码位顺序，尾部均摊，避免每层留下一小片。 */
export function planChunks(sorted: readonly number[], face: Face) {
	if (face.widthGroup === 'mono') return [Array.from(sorted)];
	const tiers: number[][] = [[], [], [], [], [], [], []];
	for (const cp of sorted) {
		const ch = String.fromCodePoint(cp);
		let tier: number;
		const rank = ranks.get(ch);
		if (rank !== undefined) tier = rank + 2;
		else if (basic.has(cp) || cp <= 0x024f || (cp >= 0x300 && cp <= 0x36f)) tier = 0;
		else if (cp >= 0xac00 && cp <= 0xd7a3) tier = 2;
		else tier = /\p{Script=Han}|\p{Co}/u.test(ch) ? 6 : 1;
		tiers[tier]?.push(cp);
	}
	// 西文轮廓较小，生僻汉字笔画较多，各层所需字数不同。
	const sizes = chunkSizes[face.widthGroup][face.weight];
	if (!sizes) throw new Error(`${face.source} 缺少分片字数配置`);
	return splitTiers(tiers, sizes);
}

/**
 * 紧凑样式表用每片的首尾码位声明范围。同一字面的范围重叠时，浏览器从后往前
 * 查找实际有字形的片，所以常用字放最后，同一层的区间互不重叠。
 */
export function compactChunks(sorted: readonly number[]) {
	const other: number[] = [];
	const standard: number[] = [];
	const frequent: number[] = [];
	for (const cp of sorted) {
		const rank = ranks.get(String.fromCodePoint(cp));
		if (rank === undefined) other.push(cp);
		else if (rank === 3) standard.push(cp);
		else frequent.push(cp);
	}
	// 常用字在长文里几乎都会命中，规范字只零星命中，余下的大字库以减少规则数为主。
	return splitTiers([other, standard, frequent], [1600, 380, 900]);
}

function splitTiers(tiers: number[][], sizes: number[]) {
	const chunks: number[][] = [];
	for (const [i, tier] of tiers.entries()) {
		const n = Math.ceil(tier.length / (sizes[i] as number));
		for (let k = 0; k < n; k++)
			chunks.push(
				tier.slice(Math.round((k * tier.length) / n), Math.round(((k + 1) * tier.length) / n)),
			);
	}
	return chunks;
}
const chunkSizes: Record<'serif' | 'kai', Partial<Record<Face['weight'], number[]>>> = {
	serif: {
		300: [1000, 620, 1350, 320, 290, 280, 285],
		400: [1000, 540, 1350, 275, 250, 240, 235],
	},
	kai: {
		400: [1000, 670, 1600, 240, 215, 200, 185],
		500: [1000, 670, 1500, 240, 215, 200, 175],
	},
};
