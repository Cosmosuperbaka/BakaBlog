/**
 * 枝与茎：走出脊线，配上根粗梢细、节处略顿的宽度，写成一个有起收的形。
 * 各花种的枝势（梅的折角、桃杏的柔条、草本的直茎）由参数给出，生长的算法共用这一份。
 */

import type { Rng } from '../seed.ts';
import { dots } from './flower.ts';
import {
	add,
	along,
	angleOf,
	dist,
	norm,
	type Path,
	type Pt,
	perp,
	polar,
	sub,
	taper,
} from './geom.ts';
import type { ColorKey } from './paint.ts';
import type { Item, Scene, Shape } from './scene.ts';

export interface WalkOptions {
	/** 分几段走。 */
	segs: number;
	/** 每段方向的随机摆动（弧度）。 */
	wobble: number;
	/** 折角：每个节点以这个概率猛地一折，折的幅度。梅枝靠它。 */
	kink?: { chance: number; angle: number };
	/** 方向朝某个角度（或朝某个目标点）回归的力度，0 到 1：免得越走越偏。 */
	pull?: { angle: number; k: number; target?: Pt };
	/** 每段方向的固定偏转（弧度），走出一条弧。 */
	arc?: number;
}

/** 从 start 出发，沿 angle 方向走出一条长 length 的脊线。 */
export function walk(start: Pt, angle: number, length: number, o: WalkOptions, rng: Rng): Pt[] {
	const pts: Pt[] = [start];
	let a = angle;
	let flip = rng.sign();
	const step = length / o.segs;
	for (let i = 0; i < o.segs; i++) {
		if (i > 0) {
			a += rng.range(-o.wobble, o.wobble) + (o.arc ?? 0);
			if (o.kink && rng.chance(o.kink.chance)) {
				a += flip * o.kink.angle * rng.range(0.6, 1.1);
				flip = -flip as 1 | -1;
			}
			if (o.pull) {
				const goal = o.pull.target ? angleOf(sub(o.pull.target, pts[i] as Pt)) : o.pull.angle;
				a += (goal - a) * o.pull.k;
			}
		}
		pts.push(add(pts[i] as Pt, polar(a, step * rng.range(0.8, 1.2))));
	}
	return pts;
}

/** 根粗梢细的宽度：按弧长从 w0 收到 w1，节点处略鼓一点。 */
export function widths(pts: readonly Pt[], w0: number, w1: number, knot = 0.12): number[] {
	let total = 0;
	const acc = [0];
	for (let i = 1; i < pts.length; i++) {
		total += dist(pts[i - 1] as Pt, pts[i] as Pt);
		acc.push(total);
	}
	return acc.map((s, i) => {
		const t = total === 0 ? 0 : s / total;
		const w = w0 + (w1 - w0) * t ** 0.65;
		return i > 0 && i < pts.length - 1 ? w * (1 + knot) : w;
	});
}

/** 一根枝：脊线、各点宽度与它在出场次序里的位置。 */
export interface Limb {
	pts: Pt[];
	ws: number[];
	step: number;
	/** 枝在脊线上 t 处（0 到 1）的位置、方向与宽度。 */
	at(t: number): { p: Pt; dir: Pt; w: number };
}

export function limb(pts: Pt[], ws: number[], step: number): Limb {
	return {
		pts,
		ws,
		step,
		at(t) {
			const { p, dir } = along(pts, t);
			const i = Math.min(ws.length - 1, Math.floor(t * (ws.length - 1)));
			const f = t * (ws.length - 1) - i;
			const w = (ws[i] ?? 0) * (1 - f) + (ws[Math.min(ws.length - 1, i + 1)] ?? 0) * f;
			return { p, dir, w };
		},
	};
}

export interface DrawLimbOptions {
	color: ColorKey;
	z?: number;
	tension?: number;
	/** 起端是平切口：入画的一端。分出来的枝从母枝里长出，起端藏在母枝下面，用圆头。 */
	flatStart?: boolean;
	tip?: number;
	/** 额外的形（苔点、刺）一起放进这根枝的元素里。 */
	extra?: Shape[];
	/** 白描时的线宽。 */
	w?: number;
	/** 入画的那根：把伸到画框外的部分压回边上，切口就贴着画框。 */
	entry?: { W: number; H: number };
}

export function drawLimb(scene: Scene, l: Limb, o: DrawLimbOptions): Item {
	let path = taper(l.pts, l.ws, {
		tension: o.tension ?? 1,
		flatStart: o.flatStart ?? false,
		tip: o.tip ?? 1.2,
	});
	const frame = o.entry;
	const clamp = (p: Path) =>
		frame
			? p.map(([x, y]) => [Math.min(frame.W, Math.max(0, x)), Math.min(frame.H, Math.max(0, y))])
			: p;
	path = clamp(path);
	return scene.add({
		kind: 'branch',
		step: l.step,
		origin: l.pts[0] as Pt,
		z: o.z ?? 0,
		shapes: [
			{ path, role: 'body', color: o.color, ...(o.w === undefined ? {} : { w: o.w }) },
			// 苔点、刺也一样压回框里。
			...(o.extra ?? []).map((shape) => ({ ...shape, path: clamp(shape.path) })),
		],
		...(frame ? { entry: true } : {}),
	});
}

/** 苔点：沿枝的两缘撒在节与弯处，疏密成团。 */
export function moss(l: Limb, count: number, size: number, rng: Rng): Pt[] {
	const pts: Pt[] = [];
	while (pts.length < count) {
		// 一团两三点：先定团的位置，再在旁边点几下。
		const t = rng.range(0.05, 0.8);
		const { p, dir, w } = l.at(t);
		const side = rng.chance(0.7) ? 1 : -1;
		const n = perp(dir);
		const center = add(p, polar(angleOf(n), side * w * rng.range(0.36, 0.5)));
		const group = rng.int(1, 3);
		for (let i = 0; i < group && pts.length < count; i++) {
			pts.push(
				add(
					center,
					add(
						polar(angleOf(dir), rng.range(-1.6, 1.6) * size),
						polar(angleOf(n), side * rng.range(-0.4, 0.6) * size),
					),
				),
			);
		}
	}
	return pts;
}

export const mossShape = (pts: readonly Pt[], size: number, color: ColorKey = 'moss'): Shape => ({
	path: dots(pts),
	role: 'dot',
	color,
	w: size,
});

/**
 * 母枝上 t 处向 side 一侧分出去的方向。折枝从左下入画，分枝不往左边回头，
 * 所以方向限制在朝上偏左一点到朝右下之间。
 */
export function sideAngle(l: Limb, t: number, side: 1 | -1, spread: number): number {
	const { dir } = l.at(t);
	return Math.max(-1.75, Math.min(0.6, angleOf(dir) + side * spread));
}

/** 起点稍微往母枝里面缩一点，让新枝像是从母枝里长出来的。 */
export function sprout(l: Limb, t: number): Pt {
	const { p, dir } = l.at(t);
	return sub(p, norm(dir));
}

export interface StemOptions {
	/** 入画的那根：切口压在画框边上。 */
	entry?: { W: number; H: number };
	/** 白描时的线宽。 */
	w: number;
	/** 每段方向的固定偏转，让茎整体弯成一道弧。 */
	arc?: number;
}

/** 草本的一根茎：从 base 长到 top，微弯，根粗梢细。菊、蜀葵共用。 */
export function stem(
	scene: Scene,
	base: Pt,
	top: Pt,
	w0: number,
	step: number,
	rng: Rng,
	o: StemOptions,
): Limb {
	const a = angleOf(sub(top, base));
	const pts = walk(
		base,
		a + rng.sign() * rng.range(0.08, 0.2),
		dist(base, top) * 1.03,
		{ segs: 6, wobble: 0.04, pull: { angle: a, k: 0.3, target: top }, arc: o.arc ?? 0 },
		rng,
	);
	pts[pts.length - 1] = top;
	const l = limb(pts, widths(pts, w0, w0 * 0.6, 0), step);
	drawLimb(scene, l, {
		color: 'stem',
		tension: 1,
		...(o.entry ? { flatStart: true, entry: o.entry } : {}),
		w: o.w,
	});
	return l;
}
