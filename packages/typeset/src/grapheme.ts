const simple =
	/^[\x20-\x7e\t\n\f\u2000-\u200b\u2010-\u2027\u2060\u3000-\u3029\u3041-\u3096\u30a1-\u30fa\u3400-\u9fff\uff01-\uff60]*$/u;
const mark = /[\p{Grapheme_Extend}\p{Mc}\p{Emoji_Modifier}]/u;
const regional = /\p{Regional_Indicator}/u;
const pictograph = /\p{Extended_Pictographic}/u;
const control = /[\p{Cc}\u200b\u200e-\u200f\u2028-\u202e\u2060-\u206f\ufeff]/u;
let native: Intl.Segmenter | undefined;

// UAX #29 的 GB6–GB8，包含扩展谚文字母和预组音节。
function hangul(cp: number) {
	if ((cp >= 0x1100 && cp <= 0x115f) || (cp >= 0xa960 && cp <= 0xa97c)) return 'L';
	if ((cp >= 0x1160 && cp <= 0x11a7) || (cp >= 0xd7b0 && cp <= 0xd7c6)) return 'V';
	if ((cp >= 0x11a8 && cp <= 0x11ff) || (cp >= 0xd7cb && cp <= 0xd7fb)) return 'T';
	if (cp >= 0xac00 && cp <= 0xd7a3) return (cp - 0xac00) % 28 === 0 ? 'LV' : 'LVT';
	return '';
}

/** 常用 BMP 正文直接遍历。其余优先按 UAX #29；后备保留组合、变体、旗帜和 ZWJ 序列。 */
export function visitGraphemes(
	text: string,
	segmenter: Pick<Intl.Segmenter, 'segment'> | null | undefined,
	visit: (value: string, offset: number) => void,
) {
	if (!segmenter && simple.test(text)) {
		for (let i = 0; i < text.length; i++) visit(text.charAt(i), i);
		return;
	}
	let selected = segmenter;
	if (selected === undefined && typeof Intl !== 'undefined' && Intl.Segmenter) {
		native ??= new Intl.Segmenter('zh', { granularity: 'grapheme' });
		selected = native;
	}
	if (selected) {
		for (const { segment, index } of selected.segment(text)) visit(segment, index);
		return;
	}
	let group = '',
		start = 0,
		previous = '',
		lastHangul = '',
		emojiTail = false,
		emojiJoin = false;
	for (const ch of text) {
		const current = hangul(ch.codePointAt(0) ?? 0);
		const syllable =
			(lastHangul === 'L' && !!current && current !== 'T') ||
			((lastHangul === 'LV' || lastHangul === 'V') && (current === 'V' || current === 'T')) ||
			((lastHangul === 'LVT' || lastHangul === 'T') && current === 'T');
		const crlf = previous === '\r' && ch === '\n';
		const extend = mark.test(ch);
		const emoji = pictograph.test(ch);
		const flag = regional.test(ch) && group === previous && regional.test(previous);
		const attached = syllable || extend || ch === '\u200d' || (emojiJoin && emoji) || flag;
		if (group && !crlf && (control.test(previous) || control.test(ch) || !attached)) {
			visit(group, start);
			start += group.length;
			group = '';
		}
		group += ch;
		emojiJoin = ch === '\u200d' && emojiTail;
		emojiTail = emoji || (extend && emojiTail);
		previous = ch;
		lastHangul = current;
	}
	if (group) visit(group, start);
}
