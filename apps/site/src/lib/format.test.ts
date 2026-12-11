import { describe, expect, it } from 'vitest';
import { hanDate, hanMonthDay, hanYear, isoDate } from './format.ts';

describe('日期格式', () => {
	it('年份逐位读', () => {
		expect(hanYear(2026)).toBe('二〇二六');
	});

	it.each([
		['2026-12-06T04:00:00.000Z', '二〇二六年十二月六日'],
		['2025-10-10T04:00:00.000Z', '二〇二五年十月十日'],
		['2025-01-20T04:00:00.000Z', '二〇二五年一月二十日'],
		['2025-03-31T04:00:00.000Z', '二〇二五年三月三十一日'],
	])('%s → %s', (iso, expected) => {
		expect(hanDate(iso)).toBe(expected);
	});

	it('按东八区取日期，UTC 傍晚算第二天', () => {
		expect(isoDate('2026-12-10T18:00:00.000Z')).toBe('2026-12-11');
		expect(hanMonthDay('2026-12-10T18:00:00.000Z')).toBe('十二月十一日');
	});
});
