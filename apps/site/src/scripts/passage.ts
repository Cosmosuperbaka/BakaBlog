/**
 * 搜索结果里给人看的那一段：从索引的正文里围着命中的词截出来，两头落在句子或分句的边上。
 */

export interface Piece {
	text: string;
	/** 命中的词，页面上标出来。 */
	hit: boolean;
}

/** 命中处前面最多带这么多字。 */
const lead = 30;
/** 一段至少、至多这么长：宽屏两行，手机上四五行。 */
const least = 45;
const most = 90;

/** 统一组合形式、去掉 Pagefind 分词用的零宽空格。 */
const clean = (text: string) => text.normalize('NFC').replaceAll('\u200b', '');

/**
 * 索引里的正文是一整串：开头重复一遍题名；块与块之间隔一个空格，没有句末标点的块由 Pagefind
 * 补一个半角句点。补的句点在汉字旁边换成逗号，在标签后面去掉；全角标点旁边不留空格。
 */
export function bodyOf(content: string, title: string) {
	const text = clean(content);
	const head = clean(title);
	return (text.startsWith(head) ? text.slice(head.length).replace(/^[.\s]+/u, '') : text)
		.trim()
		.replace(/(?<=(?:^|\s)#[^\s#]+)\.(?=\s|$)/gu, '')
		.replace(/(?<=\p{Script=Han})\.$/u, '')
		.replace(/(?<=\p{Script=Han})\.\s+|\.\s+(?=\p{Script=Han})/gu, '，')
		.replace(/(?<=[，。、；：？！…」』）》】”’])\s+(?!#)/gu, '');
}

const western = '[\\p{Script=Latin}\\p{N}]';
const seam = new RegExp(
	`(?<=\\p{Script=Han})(?=${western})|(?<=${western})(?=\\p{Script=Han})`,
	'gu',
);
const literal = (text: string) => text.replace(/[\\^$.*+?()[\]{}|/]/gu, '\\$&');

/**
 * 在正文里找这些词：不分大小写，中西文之间空不空格都算。
 * 全是西文的要整个词对上，免得 art 亮在 start 里。
 */
export function matcher(words: readonly string[]) {
	const sources = [...new Set(words.map((word) => clean(word).trim()))]
		.filter(Boolean)
		.sort((a, b) => b.length - a.length)
		.map((word) => {
			const source = word.split(seam).map(literal).join('\\s?');
			return /\p{Script=Han}/u.test(word) ? source : `(?<!${western})${source}(?!${western})`;
		});
	return sources.length ? new RegExp(sources.join('|'), 'giu') : null;
}

/** 把命中的词单独拆出来。 */
export function pieces(text: string, pattern: RegExp | null): Piece[] {
	const out: Piece[] = [];
	let at = 0;
	for (const { index, 0: word } of pattern ? text.matchAll(pattern) : []) {
		if (index > at) out.push({ text: text.slice(at, index), hit: false });
		out.push({ text: word, hit: true });
		at = index + word.length;
	}
	if (at < text.length) out.push({ text: text.slice(at), hit: false });
	return out;
}

const sentenceStart = /(?<=[。！？…][”’」』）》]*|[.!?]["”’)]*\s)[^\s…”’」』）》]/gu;
const clauseStart = /(?<=[，、；：]|[,;:]\s)\S/gu;
const wordStart = new RegExp(
	`(?:(?<!${western})|(?!${western}))[^\\s，。、；：？！…」』）》】”’]`,
	'gu',
);
const sentenceEnd = /[。！？…]+[”’」』）》]*|[.!?]["”’)]*(?=\s)/gu;
const clauseEnd = /(?=[，、；：]|[,;:]\s)/gu;
const wordEnd = new RegExp(`(?<=\\S)(?:(?<!${western})|(?!${western}))`, 'gu');

/** 从 from 起第一处开头；到 limit 还没有就是 -1。 */
function first(text: string, pattern: RegExp, from: number, limit: number) {
	pattern.lastIndex = from;
	const index = pattern.exec(text)?.index ?? Number.POSITIVE_INFINITY;
	return index <= limit ? index : -1;
}
/** from 与 limit 之间最后一处结尾；没有就是 -1。 */
function last(text: string, pattern: RegExp, from: number, limit: number) {
	let found = -1;
	pattern.lastIndex = from;
	for (const { index, 0: mark } of text.matchAll(pattern)) {
		const end = index + mark.length;
		if (end > limit) break;
		found = end;
	}
	return found;
}

/** 几个词都要找时，从装得下最多种词的那一处起；只在题名里命中时取正文开头。 */
function focus(text: string, pattern: RegExp | null) {
	const hits = pattern ? [...text.matchAll(pattern)] : [];
	let best = { at: 0, end: 0, kinds: 0 };
	hits.forEach(({ index: at, 0: word }, i) => {
		const kinds = new Set<string>();
		for (let j = i; j < hits.length; j++) {
			const next = hits[j];
			if (!next || next.index + next[0].length > at + most - lead) break;
			kinds.add(next[0].toLowerCase());
		}
		if (kinds.size > best.kinds || !best.end)
			best = { at, end: at + word.length, kinds: kinds.size };
	});
	return best;
}

/** 围着命中处截一段。两头不在句子边上时用省略号说明没完。 */
export function passage(text: string, pattern: RegExp | null): Piece[] {
	const { at, end } = focus(text, pattern);
	// 命中处离结尾近时，前面多带一些，凑够一段。
	const reach = Math.min(at - lead, text.length - most);
	let from = 0;
	let before = '';
	if (reach > 0) {
		from = first(text, sentenceStart, reach, at);
		if (from < 0) {
			before = '…';
			from = first(text, clauseStart, reach, at);
			if (from < 0) from = first(text, wordStart, reach, at);
			if (from < 0) from = at;
		}
	}
	const floor = Math.max(from + least, end);
	const limit = Math.max(from + most, end);
	let to = text.length;
	let after = '';
	if (to > limit) {
		to = last(text, sentenceEnd, floor, limit);
		if (to < 0) {
			after = '…';
			to = last(text, clauseEnd, floor, limit);
			if (to < 0) to = last(text, wordEnd, floor, limit);
			if (to < 0) to = limit;
		}
	}
	const inner = pieces(text.slice(from, to), pattern);
	return [
		...(before ? [{ text: before, hit: false }] : []),
		...inner,
		...(after ? [{ text: after, hit: false }] : []),
	];
}
