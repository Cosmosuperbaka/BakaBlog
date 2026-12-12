import { describe, expect, it } from 'vitest';
import { createRng, hashSeed } from './seed.ts';

describe('确定性随机源', () => {
	it('散列与序列的固定向量不变', () => {
		expect([hashSeed(''), hashSeed('a'), hashSeed('雨停之后去看海')]).toEqual([
			2872998923, 444641715, 186019672,
		]);
		const rng = createRng('雨停之后去看海');
		expect([rng(), rng(), rng()].map((n) => n.toFixed(12))).toEqual([
			'0.384898404824',
			'0.618085375754',
			'0.553826986346',
		]);
		const numeric = createRng(42);
		expect([numeric(), numeric()].map((n) => n.toFixed(12))).toEqual([
			'0.601103751920',
			'0.448290558998',
		]);
	});

	it('同样的种子给出同样的序列，不同的种子给出不同的序列', () => {
		const draw = (seed: string) => {
			const rng = createRng(seed);
			return Array.from({ length: 8 }, () => rng());
		};
		expect(draw('甲')).toEqual(draw('甲'));
		expect(draw('甲')).not.toEqual(draw('乙'));
	});

	it('子序列只取决于种子与标签，与主序列取过多少个数无关', () => {
		const fresh = createRng('雨停之后去看海').fork('叶');
		const used = createRng('雨停之后去看海');
		for (let i = 0; i < 37; i++) used();
		const late = used.fork('叶');
		const expected = ['0.300298548071', '0.940579039045'];
		expect([fresh(), fresh()].map((n) => n.toFixed(12))).toEqual(expected);
		expect([late(), late()].map((n) => n.toFixed(12))).toEqual(expected);
		expect(createRng('雨停之后去看海').fork('花')()).not.toBe(
			createRng('雨停之后去看海').fork('叶')(),
		);
	});

	it('各取值方法都落在声明的范围内', () => {
		const rng = createRng('范围');
		const seen = new Set<number>();
		for (let i = 0; i < 2000; i++) {
			const x = rng();
			expect(x).toBeGreaterThanOrEqual(0);
			expect(x).toBeLessThan(1);
			const y = rng.range(-3, 5);
			expect(y).toBeGreaterThanOrEqual(-3);
			expect(y).toBeLessThan(5);
			const n = rng.int(1, 6);
			expect(Number.isInteger(n)).toBe(true);
			seen.add(n);
			expect(['梅', '杏', '桃']).toContain(rng.pick(['梅', '杏', '桃']));
			expect([1, -1]).toContain(rng.sign());
		}
		expect([...seen].sort()).toEqual([1, 2, 3, 4, 5, 6]);
		expect(rng.chance(0)).toBe(false);
		expect(rng.chance(1)).toBe(true);
		expect(() => rng.pick([])).toThrow(RangeError);
	});

	it('取值大致均匀', () => {
		const rng = createRng('均值');
		let sum = 0;
		for (let i = 0; i < 100_000; i++) sum += rng();
		expect(sum / 100_000).toBeCloseTo(0.5, 2);
	});
});
