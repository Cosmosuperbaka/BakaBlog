import { describe, expect, it } from 'vitest';
import { han, hanDate, hanNumber, monthOf, numDate, yearOf } from './dates.ts';

describe('日期写法', () => {
	it('汉字按旧式读法写，按站点时区取日', () => {
		expect(hanDate('2026-12-08T04:00:00Z', 'Asia/Shanghai')).toBe('十二月八日');
		expect(hanDate('2026-11-23T04:00:00Z', 'Asia/Shanghai')).toBe('十一月廿三日');
		expect(hanDate('2026-11-23T04:00:00Z', 'Asia/Shanghai', true)).toBe('二〇二六年十一月廿三日');
		expect(hanDate('2026-12-31T20:00:00Z', 'Asia/Shanghai', true)).toBe('二〇二七年一月一日');
		expect(hanDate('2026-10-20T04:00:00Z', 'Asia/Shanghai')).toBe('十月二十日');
		expect(hanDate('2026-10-30T04:00:00Z', 'Asia/Shanghai')).toBe('十月三十日');
		expect(hanDate('2026-10-31T04:00:00Z', 'Asia/Shanghai')).toBe('十月卅一日');
		expect(hanDate('2026-01-10T00:00:00Z', 'Asia/Shanghai')).toBe('一月十日');
	});

	it('年份与月份按站点时区取，跨年的那几个小时不会差一年', () => {
		expect(yearOf('2025-12-31T17:00:00Z', 'Asia/Shanghai')).toBe(2026);
		expect(yearOf('2025-12-31T17:00:00Z', 'UTC')).toBe(2025);
		expect(monthOf('2025-12-31T17:00:00Z', 'Asia/Shanghai')).toBe(1);
		expect(monthOf('2025-12-31T17:00:00Z', 'UTC')).toBe(12);
	});

	it('数字补零，用连字符', () => {
		expect(numDate('2026-12-07T20:00:00Z', 'Asia/Shanghai')).toBe('2026-12-08');
		expect(numDate('2025-12-31T17:00:00Z', 'Asia/Shanghai')).toBe('2026-01-01');
	});

	it('序号与年份', () => {
		expect([0, 1, 10, 11, 12, 19, 20, 21, 23, 30, 31, 45, 99].map(hanNumber)).toEqual([
			'〇',
			'一',
			'十',
			'十一',
			'十二',
			'十九',
			'二十',
			'廿一',
			'廿三',
			'三十',
			'卅一',
			'四十五',
			'九十九',
		]);
		expect([100, 101, 109, 110, 111, 120, 123, 200, 205, 999].map(hanNumber)).toEqual([
			'一百',
			'一百零一',
			'一百零九',
			'一百一十',
			'一百一十一',
			'一百二十',
			'一百二十三',
			'二百',
			'二百零五',
			'九百九十九',
		]);
		for (const bad of [-1, 1000, 1.5, Number.NaN]) expect(() => hanNumber(bad)).toThrow(RangeError);
		expect(han(2026)).toBe('二〇二六');
	});
});
