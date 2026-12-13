const simple =
	/^[\x20-\x7e\t\n\f\u2000-\u200b\u2010-\u2027\u2060\u3000-\u3029\u3041-\u3096\u30a1-\u30fa\u3400-\u9fff\uff01-\uff60]*$/u;
let native: Intl.Segmenter | undefined;
export function hasSegmenter() {
	return typeof Intl !== 'undefined' && typeof Intl.Segmenter === 'function';
}

/** 常用 BMP 正文直接遍历，其余交给原生或调用方注入的字素切分器。 */
export function visitGraphemes(
	text: string,
	segmenter: Pick<Intl.Segmenter, 'segment'> | undefined,
	visit: (value: string, offset: number) => void,
) {
	if (!segmenter && simple.test(text)) {
		for (let i = 0; i < text.length; i++) visit(text.charAt(i), i);
		return;
	}
	if (!segmenter) {
		native ??= new Intl.Segmenter('zh', { granularity: 'grapheme' });
		segmenter = native;
	}
	for (const { segment, index } of segmenter.segment(text)) visit(segment, index);
}
