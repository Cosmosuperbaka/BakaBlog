import { describe, expect, it } from 'vitest';
import { hanDate, numDate } from './dates.ts';

describe('日期写法', () => {
	it('汉字按读法写，按站点时区取日', () => {
		expect(hanDate('2026-12-08T04:00:00Z', 'Asia/Shanghai')).toBe('十二月八日');
		expect(hanDate('2026-03-20T00:00:00Z', 'Asia/Shanghai', true)).toBe('二〇二六年三月二十日');
		expect(hanDate('2026-01-10T00:00:00Z', 'Asia/Shanghai')).toBe('一月十日');
		expect(hanDate('2026-05-31T18:00:00Z', 'Asia/Shanghai')).toBe('六月一日');
	});

	it('数字补零', () => {
		expect(numDate('2026-12-08T04:00:00Z', 'Asia/Shanghai')).toBe('2026.12.08');
		expect(numDate('2025-12-31T17:00:00Z', 'Asia/Shanghai')).toBe('2026.01.01');
	});
});
