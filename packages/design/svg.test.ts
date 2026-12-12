import { describe, expect, it } from 'vitest';
import { escapeXml, num, point, uid } from './svg.ts';

describe('SVG 小工具', () => {
	it('数字最多保留给定位数的小数，并去掉多余的 0', () => {
		expect(num(12)).toBe('12');
		expect(num(1.5)).toBe('1.5');
		expect(num(1.04)).toBe('1');
		expect(num(1.26)).toBe('1.3');
		expect(num(-0.04)).toBe('0');
		expect(num(0.126, 2)).toBe('0.13');
		expect(point(7.25, -2)).toBe('7.3 -2');
	});

	it('遇到不是有限数的坐标直接报错，不把 NaN 写进图里', () => {
		expect(() => num(Number.NaN)).toThrow(RangeError);
		expect(() => num(Number.POSITIVE_INFINITY)).toThrow(RangeError);
	});

	it('转义文本与属性值里的特殊字符', () => {
		expect(escapeXml(`<a href="x">&'</a>`)).toBe(
			'&lt;a href=&quot;x&quot;&gt;&amp;&#39;&lt;/a&gt;',
		);
	});

	it('id 以 ui- 开头，同样的输入相同，不同的输入不同', () => {
		expect(uid('花', 12, 'spray')).toMatch(/^ui-[0-9a-z]+$/);
		expect(uid('花', 12, 'spray')).toBe(uid('花', 12, 'spray'));
		expect(uid('花', 12, 'spray')).not.toBe(uid('花', 1, 'spray'));
		expect(uid('ab', 'c')).not.toBe(uid('a', 'bc'));
	});
});
