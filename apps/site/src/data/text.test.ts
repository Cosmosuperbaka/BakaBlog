import { expect, it } from 'vitest';
import { plainText, textUnits } from './text.ts';

it('去掉标签、还原实体、按字截断', () => {
	expect(plainText('<p>路过花店，<code>git</code> &amp; 水仙</p><p>第二段</p>')).toBe(
		'路过花店，git & 水仙 第二段',
	);
	expect(plainText('<p>一二三四五六</p>', 4)).toBe('一二三四…');
	expect(plainText('<p>一二三</p>', 3)).toBe('一二三');
});

it('估算排出来的长短：汉字算一个，西文算半个多', () => {
	expect(textUnits('麦田')).toBe(2);
	expect(textUnits('麦田，')).toBe(3);
	expect(textUnits('ab')).toBeCloseTo(1.1);
	expect(textUnits('')).toBe(0);
});
