import { expect, it } from 'vitest';
import { slipLayout } from './slip.ts';

const text = (length: number) => '路过花店水仙已经上架了'.repeat(200).slice(0, length);

it('短的挂最短的一档', () => {
	expect(slipLayout(`<p>${text(30)}</p>`)).toEqual({ length: 0, long: false });
});

it('长一些就换长一档的短册，仍然最多四行', () => {
	expect(slipLayout(`<p>${text(55)}</p>`)).toEqual({ length: 1, long: false });
	expect(slipLayout(`<p>${text(70)}</p>`)).toEqual({ length: 2, long: false });
});

it('分段时段尾没写满的一列也算一列', () => {
	expect(slipLayout(`<p>${text(10)}</p>`.repeat(4))).toEqual({ length: 0, long: false });
	expect(slipLayout(`<p>${text(10)}</p>`.repeat(5)).long).toBe(true);
});

it('三档都写不下的只露开头，另给展开', () => {
	expect(slipLayout(`<p>${text(80)}</p>`)).toEqual({ length: 2, long: true });
	expect(slipLayout(`<p>${text(2000)}</p>`).long).toBe(true);
});
