/**
 * 纹样与折枝花共用的确定性随机源：同样的种子永远给出同样的序列。
 * 这里的算法一旦改动，全站每一枝花都会变，所以用测试里的固定向量锁住。
 */

function mix(h: number): number {
	let x = h;
	x ^= x >>> 16;
	x = Math.imul(x, 0x85ebca6b);
	x ^= x >>> 13;
	x = Math.imul(x, 0xc2b2ae35);
	x ^= x >>> 16;
	return x >>> 0;
}

/** 把字符串散列成 32 位无符号整数（FNV-1a，按 UTF-16 码元，末尾再搅匀一次）。 */
export function hashSeed(text: string): number {
	let h = 0x811c9dc5;
	for (let i = 0; i < text.length; i++) {
		h ^= text.charCodeAt(i);
		h = Math.imul(h, 0x01000193);
	}
	return mix(h);
}

export interface Rng {
	/** 取 [0, 1) 内的一个数。 */
	(): number;
	/** 取 [lo, hi) 内的一个数。 */
	range(lo: number, hi: number): number;
	/** 取 [lo, hi] 内的一个整数。 */
	int(lo: number, hi: number): number;
	/** 从非空列表里取一项。 */
	pick<T>(items: readonly T[]): T;
	sign(): 1 | -1;
	/** 以 p 的概率给出 true。 */
	chance(p: number): boolean;
	/**
	 * 派生一个互不干扰的子序列。子序列只取决于原始种子与标签，与主序列已经取过多少个数无关，
	 * 所以给某处细节多取或少取几个数，不会连带改变别处的走势。
	 */
	fork(label: string): Rng;
}

/** 以字符串或 32 位整数为种子建立随机源（mulberry32）。 */
export function createRng(seed: string | number): Rng {
	const origin = typeof seed === 'string' ? hashSeed(seed) : seed >>> 0;
	let state = origin;
	const next = (() => {
		state = (state + 0x6d2b79f5) >>> 0;
		let t = state;
		t = Math.imul(t ^ (t >>> 15), t | 1);
		t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
		return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
	}) as Rng;
	next.range = (lo, hi) => lo + next() * (hi - lo);
	next.int = (lo, hi) => Math.floor(next.range(lo, hi + 1));
	next.pick = <T>(items: readonly T[]) => {
		if (items.length === 0) throw new RangeError('不能从空列表里取值');
		return items[Math.floor(next() * items.length)] as T;
	};
	next.sign = () => (next() < 0.5 ? -1 : 1);
	next.chance = (p) => next() < p;
	next.fork = (label) => createRng(mix(origin ^ hashSeed(label)));
	return next;
}
