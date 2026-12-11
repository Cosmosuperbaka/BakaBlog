import { describe, expect, it } from 'vitest';
import { formatAgo, formatBytes } from './format.ts';

describe('formatAgo', () => {
	const now = Date.parse('2026-12-11T12:00:00.000Z');
	const ago = (ms: number) => formatAgo(new Date(now - ms).toISOString(), now);
	const minute = 60_000;
	const hour = 60 * minute;
	const day = 24 * hour;

	it('不足一分钟写「刚刚」', () => {
		expect(ago(20_000)).toBe('刚刚');
	});
	it('按分钟、小时、天递进', () => {
		expect(ago(5 * minute)).toBe('5 分钟前');
		expect(ago(3 * hour)).toBe('3 小时前');
		expect(ago(2 * day)).toBe('2 天前');
	});
	it('超过一周改写日期', () => {
		expect(ago(30 * day)).toMatch(/^2026-11-\d{2}$/);
	});
});

describe('formatBytes', () => {
	it('按量级换单位', () => {
		expect(formatBytes(512)).toBe('512 B');
		expect(formatBytes(20 * 1024)).toBe('20 KB');
		expect(formatBytes(3.5 * 1024 * 1024)).toBe('3.5 MB');
	});
});
