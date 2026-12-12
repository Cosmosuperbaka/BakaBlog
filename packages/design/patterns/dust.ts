/**
 * 金屑：砂地的细砂、角上的洒金、短册顶上的砂子。
 * 洒金照真的工艺分四种：碎箔（小多边形）、切箔（小方片）、野毛（细条）、砂子（细点）。
 */

import { createRng, type Rng } from '../seed.ts';
import { alpha, joinNums, maskSvg, type Pt, polygon, wrapOffsets } from './geom.ts';
import { shard } from './leaf.ts';

export const SAND_W = 240;
export const SAND_H = 240;
export const DUST_SIZE = 480;

interface Grain {
	x: number;
	y: number;
	/** 点的直径。 */
	r: number;
}

/**
 * 细点画成零长度的圆头线段：`M x y h0`，比画圆省一半以上的字节。
 * 同一粗细的点并进一条路径，点与点之间用相对移动。
 */
export function dots(grains: readonly Grain[], sizes: readonly number[], opacity = 1): string {
	let out = '';
	for (const size of sizes) {
		const group = grains.filter((g) => nearest(sizes, g.r) === size);
		if (group.length === 0) continue;
		let d = '';
		let prev: Pt | undefined;
		for (const g of group) {
			const p: Pt = [Number(g.x.toFixed(1)), Number(g.y.toFixed(1))];
			d += prev ? `m${joinNums([p[0] - prev[0], p[1] - prev[1]])}h0` : `M${joinNums(p)}h0`;
			prev = p;
		}
		out += `<path stroke="#000"${opacity < 1 ? ` stroke-opacity="${alpha(opacity)}"` : ''} stroke-width="${size}" stroke-linecap="round" d="${d}"/>`;
	}
	return out;
}

function nearest(sizes: readonly number[], r: number): number {
	let best = sizes[0] as number;
	for (const s of sizes) if (Math.abs(s - r) < Math.abs(best - r)) best = s;
	return best;
}

/** 砂地：几乎平涂，只撒极细的砂子，疏处多、密处少，不成团。 */
export function sand(seed = 'sand'): string {
	const rng = createRng(seed);
	const grains: Grain[] = [];
	for (let i = 0; i < 150; i++) {
		const g = { x: rng.range(0, SAND_W), y: rng.range(0, SAND_H), r: rng.pick([0.7, 0.7, 1, 1.4]) };
		// 越过边的点在对边补一个，平铺起来就无缝了。
		const box = { x0: g.x - g.r, y0: g.y - g.r, x1: g.x + g.r, y1: g.y + g.r };
		for (const [dx, dy] of wrapOffsets(box, SAND_W, SAND_H)) {
			grains.push({ x: g.x + dx, y: g.y + dy, r: g.r });
		}
	}
	return maskSvg(SAND_W, SAND_H, dots(grains, [0.7, 1, 1.4], 0.9));
}

interface Piece {
	kind: 'foil' | 'cut' | 'hair' | 'grain';
	points: Pt[];
	a: number;
}

/** 在 (cx, cy) 附近撒一团：中心密、外围稀。 */
function cluster(
	rng: Rng,
	cx: number,
	cy: number,
	spread: number,
	count: number,
	out: Piece[],
): void {
	for (let i = 0; i < count; i++) {
		// 两个均匀数相乘，落点偏向团心。
		const r = spread * rng() * rng.range(0.2, 1);
		const t = rng.range(0, Math.PI * 2);
		const x = cx + Math.cos(t) * r;
		const y = cy + Math.sin(t) * r;
		const roll = rng();
		const a = rng.range(0.55, 1);
		if (roll < 0.14) {
			out.push({ kind: 'foil', points: shard(rng, x, y, rng.range(3.2, 8.5), rng.int(4, 6)), a });
		} else if (roll < 0.3) {
			const s = rng.range(2.2, 5.2);
			const ang = rng.range(0, Math.PI / 2);
			const c = Math.cos(ang) * s;
			const n = Math.sin(ang) * s;
			out.push({
				kind: 'cut',
				points: [
					[x, y],
					[x + c, y + n],
					[x + c - n, y + n + c],
					[x - n, y + c],
				],
				a,
			});
		} else if (roll < 0.4) {
			const len = rng.range(6, 18);
			const ang = rng.range(0, Math.PI);
			const w = rng.range(0.5, 1);
			const dx = Math.cos(ang);
			const dy = Math.sin(ang);
			// 野毛是细长的箔丝，两头尖、中间略宽，还带一点弯。
			const bend = rng.range(-1.5, 1.5);
			out.push({
				kind: 'hair',
				points: [
					[x - dx * len, y - dy * len],
					[x - dy * w + dy * bend, y + dx * w - dx * bend],
					[x + dx * len, y + dy * len],
					[x + dy * w * 0.6 + dy * bend, y - dx * w * 0.6 - dx * bend],
				],
				a,
			});
		} else {
			out.push({ kind: 'grain', points: [[x, y]], a: rng.range(0.4, 1) * rng.range(0.6, 1.6) });
		}
	}
}

/**
 * 角上的洒金：素材的左上角是屏风的角，金屑在角上成团，往外渐稀。
 * 四个角共用这一张，由 CSS 翻转。
 */
export function dust(seed = 'dust'): string {
	const rng = createRng(seed);
	const pieces: Piece[] = [];
	// 团心沿着两条边与对角线排开，离角越远团越小、越稀。
	const centers: [number, number, number, number][] = [
		[18, 22, 90, 110],
		[96, 30, 70, 60],
		[30, 120, 80, 60],
		[170, 26, 60, 34],
		[24, 210, 64, 30],
		[120, 120, 70, 34],
		[260, 18, 60, 18],
		[14, 300, 56, 16],
		[210, 150, 60, 12],
		[340, 40, 50, 8],
		[50, 360, 50, 8],
	];
	for (const [cx, cy, spread, count] of centers) {
		const c = rng.fork(`${cx},${cy}`);
		cluster(
			c,
			cx + c.range(-10, 10),
			cy + c.range(-10, 10),
			spread,
			Math.round(count * 0.82),
			pieces,
		);
	}
	// 团与团之间再撒一层砂子，从角往外按距离衰减，不留真空。
	for (let i = 0; i < 170; i++) {
		const x = DUST_SIZE * rng() ** 2.2;
		const y = DUST_SIZE * rng() ** 2.2;
		const keep = Math.exp(-Math.hypot(x, y) / 170);
		if (rng() < keep) pieces.push({ kind: 'grain', points: [[x, y]], a: rng.range(0.5, 1.3) });
	}
	const inside = pieces.filter(({ points }) =>
		points.every(([x, y]) => x > -8 && y > -8 && x < DUST_SIZE && y < DUST_SIZE),
	);
	const shapes = new Map<string, Pt[][]>();
	for (const p of inside) {
		if (p.kind === 'grain') continue;
		const key = alpha(Math.round(p.a * 3) / 3);
		shapes.set(key, [...(shapes.get(key) ?? []), p.points]);
	}
	let body = '';
	for (const [a, list] of shapes) {
		body += `<path${a === '1' ? '' : ` fill-opacity="${a}"`} d="${list.map(polygon).join('')}"/>`;
	}
	const grains = inside
		.filter((p) => p.kind === 'grain')
		.map((p) => {
			const [x, y] = p.points[0] as Pt;
			return { x, y, r: p.a };
		});
	body += dots(grains, [0.7, 1.1, 1.6]);
	return maskSvg(DUST_SIZE, DUST_SIZE, body);
}
