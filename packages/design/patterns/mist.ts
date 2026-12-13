/**
 * 霞：屏风画里横向的金云，取源氏云的画法。每朵云是一条厚实的横带，两头是一瓣瓣鼓出来的云头，
 * 顶边上偶尔再冒出一个小云头。几朵云前后相叠，
 * 前面那朵的轮廓压在后面那朵上，叠出层次；云边撒一圈砂子，把金的边化开。
 */

import { createRng, type Rng } from '../seed.ts';
import { dots } from './dust.ts';
import { maskSvg, type Pt, smooth } from './geom.ts';

export type MistKind = 'a' | 'b' | 'c';

/** 一头的云头：各瓣占厚度的比例，以及各瓣探出去（正）或缩回来（负）多少个半径。 */
interface End {
	sizes: number[];
	shifts: number[];
}

interface Cloud {
	x0: number;
	x1: number;
	y: number;
	h: number;
	left: End;
	right: End;
	/** 顶边上冒出的小云头：位置（0 到 1）与半径。 */
	bumps: { u: number; r: number }[];
	wobble: number[];
}

interface MistSpec {
	width: number;
	height: number;
	/** 每朵云：左端、右端（占宽度的比例）、中线高度（占高度的比例）、厚度。按从后到前的次序。 */
	clouds: readonly (readonly [number, number, number, number])[];
}

/**
 * 三种变体的大致布局手工定，细处由种子抖动：
 * a 最疏，两朵，作区块之间的分隔；b 三四朵，作较重的分隔；c 最密，作内页页头与首屏的底。
 */
export const MIST: Record<MistKind, MistSpec> = {
	a: {
		width: 1200,
		height: 110,
		clouds: [
			[0.05, 0.56, 0.4, 44],
			[0.38, 0.93, 0.62, 40],
		],
	},
	b: {
		width: 1200,
		height: 190,
		clouds: [
			[0.24, 0.62, 0.26, 46],
			[0.03, 0.44, 0.47, 54],
			[0.6, 0.96, 0.7, 46],
			[0.33, 0.8, 0.64, 56],
		],
	},
	// 页头的字在左下，云都推到右边与上边，读字的地方留空。
	c: {
		width: 1200,
		height: 340,
		clouds: [
			[0.24, 0.6, 0.13, 50],
			[0.5, 0.99, 0.24, 60],
			[0.34, 0.78, 0.4, 58],
			[0.64, 1.04, 0.5, 62],
			[0.5, 0.86, 0.68, 52],
			[0.74, 1.04, 0.83, 56],
		],
	},
};

/**
 * 一头的云头：把厚度分成两三瓣，每瓣是一个比本分略大的圆，鼓出云身的上下边，
 * 瓣与瓣前后错开，像如意头那样一团一团地堆着。
 */
function planEnd(rng: Rng): End {
	const n = rng.chance(0.6) ? 2 : 3;
	const raw = Array.from({ length: n }, () => rng.range(0.8, 1.25));
	const sum = raw.reduce((a, b) => a + b, 0);
	const lead = rng.int(0, n - 1);
	return {
		sizes: raw.map((v) => v / sum),
		// 总有一瓣明显探出去，其余往回缩，云头才不像一截切平的木头。
		shifts: raw.map((_, i) => (i === lead ? rng.range(0.5, 0.9) : rng.range(-0.7, -0.1))),
	};
}

function arc(cx: number, cy: number, r: number, from: number, to: number, steps: number): Pt[] {
	return Array.from({ length: steps + 1 }, (_, i) => {
		const a = from + ((to - from) * i) / steps;
		return [cx + Math.cos(a) * r, cy + Math.sin(a) * r] as Pt;
	});
}

/**
 * 一头的轮廓，从顶边走到底边。dir 为 1 是右头（向右鼓），-1 是左头。
 * 瓣与瓣相接处的点重复一次：smooth() 不经过中间的点，重复的点才能把凹口留尖。
 */
function endShape(end: End, x: number, top: number, bottom: number, dir: 1 | -1): Pt[] {
	const h = bottom - top;
	const pts: Pt[] = [];
	let y = top;
	end.sizes.forEach((size, i) => {
		const seg = h * size;
		// 瓣比本分大三成，上下都鼓出云身一点；相邻两瓣在凹口处相交。
		const r = (seg / 2) * 1.3;
		const cx = x + dir * (end.shifts[i] as number) * r;
		const cy = y + seg / 2;
		const reach = Math.asin(Math.min(1, seg / 2 / r));
		const from = dir === 1 ? -reach : Math.PI + reach;
		const to = dir === 1 ? reach : Math.PI - reach;
		const head = i === 0 ? -Math.PI / 2 : 0;
		const tail = i === end.sizes.length - 1 ? Math.PI / 2 : 0;
		const piece = arc(cx, cy, r, from + dir * head, to + dir * tail, 5);
		if (i > 0) pts.push(piece[0] as Pt);
		pts.push(...piece);
		if (i < end.sizes.length - 1) pts.push(piece[piece.length - 1] as Pt);
		y += seg;
	});
	return pts;
}

function outline(c: Cloud): Pt[] {
	const top = c.y - c.h / 2;
	const bottom = c.y + c.h / 2;
	const len = c.x1 - c.x0;
	const steps = Math.max(4, Math.round(len / 60));
	const wob = (i: number, k: number) => (c.wobble[(i + k) % c.wobble.length] as number) * 1.2;
	const pts: Pt[] = [];
	for (let i = 0; i <= steps; i++) {
		const x = c.x0 + (len * i) / steps;
		const bump = c.bumps.find((b) => Math.abs(c.x0 + b.u * len - x) < len / steps / 2);
		if (bump) {
			const piece = arc(
				c.x0 + bump.u * len,
				top + bump.r * 0.5,
				bump.r,
				Math.PI * 1.1,
				Math.PI * 1.9,
				6,
			);
			pts.push(piece[0] as Pt, ...piece, piece[piece.length - 1] as Pt);
		} else pts.push([x, top + wob(i, 0)]);
	}
	pts.push(...endShape(c.right, c.x1, top, bottom, 1));
	for (let i = steps; i >= 0; i--) pts.push([c.x0 + (len * i) / steps, bottom + wob(i, 3)]);
	pts.push(...endShape(c.left, c.x0, top, bottom, -1).reverse());
	return pts;
}

function planMist(kind: MistKind, seed: string): Cloud[] {
	const spec = MIST[kind];
	const rng = createRng(seed);
	return spec.clouds.map(([a, b, c, h]) => {
		const thick = h + rng.range(-3, 3);
		return {
			x0: (a + rng.range(-0.015, 0.015)) * spec.width,
			x1: (b + rng.range(-0.015, 0.015)) * spec.width,
			y: c * spec.height + rng.range(-2, 2),
			h: thick,
			left: planEnd(rng),
			right: planEnd(rng),
			bumps: rng.chance(0.5) ? [{ u: rng.range(0.5, 0.8), r: thick * rng.range(0.42, 0.55) }] : [],
			wobble: Array.from({ length: 7 }, () => rng.range(-1, 1)),
		};
	});
}

/** 霞的外形与边上的砂子。叠的颜色是 --leaf-deep：砂子与轮廓线都用它。 */
export function mist(kind: MistKind, seed = `mist:${kind}`): string {
	const spec = MIST[kind];
	const clouds = planMist(kind, seed);
	// 砂子贴着云的上下边撒，离边越远越稀；两头多撒一些，云头像是化开的。
	const grains: { x: number; y: number; r: number }[] = [];
	const sandRng = createRng(`${seed}:sand`);
	for (const c of clouds) {
		const count = Math.round((c.x1 - c.x0) / 11);
		for (let i = 0; i < count; i++) {
			const off = 3 + 22 * sandRng() ** 2;
			const atEnd = sandRng.chance(0.3);
			const side = sandRng.chance(0.5);
			const x = atEnd
				? side
					? c.x0 - c.h * 0.4 - off
					: c.x1 + c.h * 0.4 + off
				: sandRng.range(c.x0, c.x1);
			const y = atEnd
				? c.y + sandRng.range(-c.h / 2, c.h / 2)
				: c.y + sandRng.sign() * (c.h / 2 + off);
			if (y < 2 || y > spec.height - 2 || x < 2 || x > spec.width - 2) continue;
			grains.push({ x, y, r: sandRng.pick([1.2, 1.8, 1.8, 2.6]) });
		}
	}
	const outer = clouds.map((c) => smooth(outline(c), true)).join('');
	return maskSvg(
		spec.width,
		spec.height,
		`<path d="${outer}"/>${dots(grains, [1.2, 1.8, 2.6], 0.8)}`,
	);
}

/**
 * 霞的内芯，叠的颜色是 --leaf。从后到前一朵朵画进蒙版：白的是云身，黑的描边把云身往里收一圈，
 * 也在后面那朵云上划出前面这朵的轮廓，叠出一层压一层的样子。
 */
export function mistCore(kind: MistKind, seed = `mist:${kind}`): string {
	const { width, height } = MIST[kind];
	const paths = planMist(kind, seed)
		.map((c) => `<path d="${smooth(outline(c), true)}"/>`)
		.join('');
	return maskSvg(
		width,
		height,
		`<mask id="m" maskUnits="userSpaceOnUse" x="0" y="0" width="${width}" height="${height}"><g fill="#fff" stroke="#000" stroke-width="3.2" stroke-linejoin="round">${paths}</g></mask><rect width="${width}" height="${height}" mask="url(#m)"/>`,
	);
}
