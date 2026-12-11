import { expect, it } from 'vitest';
import { advanceOf, type FontTable } from './font.ts';

const table: FontTable = {
	unitsPerEm: 2000,
	advances: [
		[0x20, 1, 580],
		[0x41, 2, 1300],
		[0x4e00, 20902, 2000],
	],
};

it('按码位查到所在行程的宽度并换算成 em', () => {
	expect(advanceOf(table, 0x20)).toBe(0.29);
	expect(advanceOf(table, 0x42)).toBe(0.65);
	expect(advanceOf(table, 0x4e00)).toBe(1);
	expect(advanceOf(table, 0x9fa5)).toBe(1);
});

it('行程之间与两端之外的码位查不到', () => {
	expect(advanceOf(table, 0x1f)).toBeUndefined();
	expect(advanceOf(table, 0x43)).toBeUndefined();
	expect(advanceOf(table, 0x9fa6)).toBeUndefined();
	expect(advanceOf({ unitsPerEm: 1000, advances: [] }, 0x41)).toBeUndefined();
});
