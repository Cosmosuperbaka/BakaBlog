import { describe, expect, it } from 'vitest';
import { han, hanDate, hanNumber, numDate } from './dates.ts';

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

	it('数字补零，用连字符', () => {
		expect(numDate('2026-12-07T20:00:00Z', 'Asia/Shanghai')).toBe('2026-12-08');
		expect(numDate('2025-12-31T17:00:00Z', 'Asia/Shanghai')).toBe('2026-01-01');
	});

	it('序号与年份', () => {
		expect([1, 10, 12, 20, 23, 31, 45].map(hanNumber)).toEqual([
			'一',
			'十',
			'十二',
			'二十',
			'廿三',
			'卅一',
			'四十五',
		]);
		expect(han(2026)).toBe('二〇二六');
	});
});
