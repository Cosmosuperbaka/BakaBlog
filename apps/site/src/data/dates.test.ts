import { expect, it } from 'vitest';
import { dateParts, dotDate, fullDate, monthDay, monthName } from './dates.ts';

it('按站点时区取日子，跨年跨月都算对', () => {
	const eve = '2025-12-31T16:05:00Z';
	const shanghai = dateParts(eve, 'Asia/Shanghai');
	expect(shanghai).toEqual({ year: 2026, month: 1, day: 1 });
	expect(fullDate(shanghai)).toBe('2026 年 1 月 1 日');
	expect(monthDay(shanghai)).toBe('1 月 1 日');
	expect(dotDate(shanghai)).toBe('01.01');
	expect(fullDate(dateParts(eve, 'UTC'))).toBe('2025 年 12 月 31 日');
});

it('月份写成汉字', () => {
	expect([1, 9, 10, 11, 12].map(monthName)).toEqual(['一月', '九月', '十月', '十一月', '十二月']);
});
