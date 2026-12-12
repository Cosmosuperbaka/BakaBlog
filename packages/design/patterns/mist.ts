/**
 * 霞：屏风画里横向的金云（すやり霞）。几条长短不一、两端浑圆的横带上下错落地叠在一起，
 * 叠出来的外形有台阶；带子边上撒一圈砂子，把金带的边化开。
 */

import { createRng } from '../seed.ts';
import { dots } from './dust.ts';
import { maskSvg, type Pt, smooth } from './geom.ts';

export type MistKind = 'a' | 'b' | 'c';

interface Band {
	x0: number;
	x1: number;
	y: number;
	h: number;
	/** 左右两头收细的程度，0 是不收。 */
	tailL: number;
	tailR: number;
	wobble: number[];
}

interface MistSpec {
	width: number;
	height: number;
	/** 每条带：左端、右端（占宽度的比例）、中线高度（占高度的比例）、带宽。 */
	bands: readonly (readonly [number, number, number, number])[];
}

/**
 * 三种变体的大致布局手工定，细处由种子抖动：
 * a 最疏，两条带，作区块之间的分隔；b 三四条，作较重的分隔；c 最密，作内页页头的底。
 */
export const MIST: Record<MistKind, MistSpec> = {
	a: {
		width: 1200,
		height: 90,
		bands: [
			[0.04, 0.6, 0.38, 32],
			[0.4, 0.95, 0.64, 26],
		],
	},
	b: {
		width: 1200,
		height: 160,
		bands: [
			[0.2, 0.6, 0.24, 30],
			[0.02, 0.46, 0.44, 40],
			[0.34, 0.9, 0.6, 38],
			[0.6, 0.97, 0.8, 30],
		],
	},
	// 页头的字在左下，云都推到右边与上边，读字的地方留空。
	c: {
		width: 1200,
		height: 320,
		bands: [
			[0.22, 0.62, 0.11, 34],
			[0.46, 0.99, 0.22, 46],
			[0.32, 0.8, 0.36, 42],
			[0.6, 1.02, 0.48, 48],
			[0.5, 0.86, 0.63, 36],
			[0.72, 1.02, 0.76, 42],
		],
	},
};

/**
 * 一条霞：上下两条边略有起伏，两头浑圆，一头常常收细，像拖出去的云尾。
 * inset 大于 0 时整条往里收，得到内芯：外形用深金、内芯用金，叠出一圈细边。
 */
function bandShape(band: Band, inset: number): Pt[] {
	const { x0, x1, y, h, tailL, tailR, wobble } = band;
	const pts: Pt[] = [];
	const thick = (u: number) => (h / 2) * (1 - tailL * (1 - u) ** 3 - tailR * u ** 3) - inset;
	const len = x1 - x0;
	const rL = thick(0);
	const rR = thick(1);
	const steps = Math.max(4, Math.round(len / 45));
	for (let i = 0; i <= steps; i++) {
		const u = i / steps;
		const x = x0 + rL + (len - rL - rR) * u;
		pts.push([x, y - thick(u) + (wobble[i % wobble.length] as number) * 0.6]);
	}
	for (let k = 1; k < 6; k++) {
		const a = -Math.PI / 2 + (k / 6) * Math.PI;
		pts.push([x1 - rR + Math.cos(a) * rR, y + Math.sin(a) * rR]);
	}
	for (let i = steps; i >= 0; i--) {
		const u = i / steps;
		const x = x0 + rL + (len - rL - rR) * u;
		pts.push([x, y + thick(u) + (wobble[(i + 3) % wobble.length] as number) * 0.6]);
	}
	for (let k = 1; k < 6; k++) {
		const a = Math.PI / 2 + (k / 6) * Math.PI;
		pts.push([x0 + rL + Math.cos(a) * rL, y + Math.sin(a) * rL]);
	}
	return pts;
}

function planMist(kind: MistKind, seed: string): Band[] {
	const spec = MIST[kind];
	const rng = createRng(seed);
	return spec.bands.map(([a, b, c, h]) => ({
		x0: (a + rng.range(-0.015, 0.015)) * spec.width,
		x1: (b + rng.range(-0.015, 0.015)) * spec.width,
		y: c * spec.height + rng.range(-2, 2),
		h: h + rng.range(-2, 2),
		tailL: rng.chance(0.5) ? rng.range(0.25, 0.45) : rng.range(0, 0.1),
		tailR: rng.chance(0.5) ? rng.range(0.25, 0.45) : rng.range(0, 0.1),
		wobble: Array.from({ length: 7 }, () => rng.range(-1, 1)),
	}));
}

/** 霞的外形与边上的砂子。叠的颜色是 --leaf-deep：砂子与那一圈细边都用它。 */
export function mist(kind: MistKind, seed = `mist:${kind}`): string {
	const spec = MIST[kind];
	const bands = planMist(kind, seed);
	// 砂子贴着带边撒，离边越远越稀；两端多撒一些，带头像是化开的。
	const grains: { x: number; y: number; r: number }[] = [];
	const sandRng = createRng(`${seed}:sand`);
	for (const band of bands) {
		const count = Math.round((band.x1 - band.x0) / 9);
		for (let i = 0; i < count; i++) {
			const atEnd = sandRng.chance(0.3);
			const off = 2 + 18 * sandRng() ** 2;
			let x: number;
			let y: number;
			if (atEnd) {
				const left = sandRng.chance(0.5);
				const t = sandRng.range(-Math.PI / 2, Math.PI / 2);
				const r = band.h / 2 + off;
				x = left ? band.x0 + band.h / 2 - Math.cos(t) * r : band.x1 - band.h / 2 + Math.cos(t) * r;
				y = band.y + Math.sin(t) * r;
			} else {
				x = sandRng.range(band.x0 + band.h / 2, band.x1 - band.h / 2);
				y = band.y + sandRng.sign() * (band.h / 2 + off);
			}
			if (y < 2 || y > spec.height - 2 || x < 2 || x > spec.width - 2) continue;
			grains.push({ x, y, r: sandRng.pick([1.2, 1.8, 1.8, 2.6]) });
		}
	}
	const outer = bands.map((b) => smooth(bandShape(b, 0), true)).join('');
	return maskSvg(
		spec.width,
		spec.height,
		`<path d="${outer}"/>${dots(grains, [1.2, 1.8, 2.6], 0.8)}`,
	);
}

/** 霞的内芯：比外形往里收一圈，叠的颜色是 --leaf。 */
export function mistCore(kind: MistKind, seed = `mist:${kind}`): string {
	const spec = MIST[kind];
	const core = planMist(kind, seed)
		.map((b) => smooth(bandShape(b, 1.4), true))
		.join('');
	return maskSvg(spec.width, spec.height, `<path d="${core}"/>`);
}
