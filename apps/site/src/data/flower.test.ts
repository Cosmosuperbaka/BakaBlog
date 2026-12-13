import { flora } from '@bakablog/design/flora';
import { describe, expect, it } from 'vitest';
import { blossomMonth, drawFlower, monthNames } from './flower.ts';

describe('借花', () => {
	it('十二个月都能画出花，已画的月份不借', () => {
		for (let month = 1; month <= 12; month++) {
			const used = blossomMonth(month);
			expect(() => flora({ month: used, seed: '试', format: 'bloom' })).not.toThrow();
			if (used !== month) expect(() => flora({ month, seed: '试', format: 'bloom' })).toThrow();
		}
		expect(blossomMonth(1)).toBe(1);
	});

	it('缺月借最近的已画月份，同样远取前一个月，跨年回绕', () => {
		const drawn = new Set([1, 2, 3, 4, 6, 9]);
		expect(blossomMonth(4, drawn)).toBe(4);
		expect(blossomMonth(5, drawn)).toBe(4);
		expect(blossomMonth(8, drawn)).toBe(9);
		expect(blossomMonth(7, drawn)).toBe(6);
		expect(blossomMonth(12, drawn)).toBe(1);
		expect(blossomMonth(11, drawn)).toBe(9);
		expect(() => blossomMonth(5, new Set())).toThrow();
	});

	it('同样的输入画出同样的花', () => {
		const a = drawFlower({ month: 12, seed: '冬至', format: 'sprig' });
		const b = drawFlower({ month: 12, seed: '冬至', format: 'sprig' });
		expect(a.svg).toBe(b.svg);
	});

	it('月令十二个', () => {
		expect(monthNames).toHaveLength(12);
	});
});
