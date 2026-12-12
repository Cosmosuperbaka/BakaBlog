/**
 * 叶：在叶自己的坐标里画（叶柄在原点，叶尖沿 +x），放进画面时再旋转、缩放、翻转。
 * 叶缘的齿、裂，叶脉，阴阳两半的分染，正反面，都在这里统一处理。
 */

import type { Rng } from '../seed.ts';
import { strokes } from './flower.ts';
import { blob, type Pt, taper } from './geom.ts';
import type { ColorKey } from './paint.ts';
import { radius, type Shape } from './scene.ts';

export interface LeafForm {
	length: number;
	width: number;
	/** 最宽处在叶长的哪里，0 到 1。 */
	widest?: number;
	/** 0.5 左右圆钝，1 以上狭长。 */
	fullness?: number;
	/** 叶尖渐尖的长度，按叶长的比例。 */
	acumen?: number;
	/** 细齿：个数与深浅（按叶宽的比例）。山茶、桂。 */
	serrate?: { count: number; depth: number };
	/** 缺刻或裂片：每侧的个数与深浅（0 到 1）。菊、牡丹的小叶。 */
	lobes?: { count: number; depth: number };
	/** 中脉的弯曲：正值向左弯。 */
	bend?: number;
	/** 叶柄长度。 */
	stalk?: number;
}

export interface LeafPaint {
	/** 看到的是叶背。 */
	back?: boolean;
	/** 侧脉对数。 */
	veins?: number;
	/** 阴阳叶：把一半染深。 */
	halfTint?: boolean;
	/** 叶柄的颜色。 */
	stalk?: ColorKey;
	w?: number;
}

const profile = (f: LeafForm, t: number): number => {
	const widest = f.widest ?? 0.4;
	const p = Math.log(0.5) / Math.log(widest);
	return (f.width / 2) * Math.sin(Math.PI * t ** p) ** (f.fullness ?? 0.7);
};

/** 中脉弯曲后的坐标：u 沿叶长，v 是离中脉的距离（正值在左）。 */
const bender = (f: LeafForm) => {
	const k = (f.bend ?? 0) / f.length;
	return ([u, v]: Pt): Pt => {
		const a = k * u;
		const cx = Math.abs(k) < 1e-6 ? u : Math.sin(a) / k;
		const cy = Math.abs(k) < 1e-6 ? 0 : -(1 - Math.cos(a)) / k;
		return [cx - Math.sin(a) * v, cy - Math.cos(a) * v];
	};
};

/** 叶缘各处的半宽，已经算进渐尖、裂片与细齿。 */
function edge(f: LeafForm, rng?: Rng): { t: number; hw: number }[] {
	const ac = f.acumen ?? 0.15;
	const lobes = f.lobes;
	const serrate = f.serrate;
	const n = Math.max(12, (lobes?.count ?? 0) * 8, (serrate?.count ?? 0) * 2);
	const out: { t: number; hw: number }[] = [];
	for (let i = 1; i < n; i++) {
		const t = i / n;
		let hw = profile(f, t);
		if (t > 1 - ac) hw *= ((1 - t) / ac) ** 0.6;
		if (lobes) {
			const s = Math.abs(Math.sin(lobes.count * Math.PI * (t * 0.95 + 0.05)));
			hw *= 1 - lobes.depth * (1 - s) ** 2.5 * (0.85 + (rng ? rng.range(0, 0.3) : 0.15));
		}
		if (serrate && t > 0.12 && t < 0.94 && i % 2 === 1) hw *= 1 - serrate.depth;
		out.push({ t, hw });
	}
	return out;
}

/** 叶的轮廓（已弯曲）：左缘从叶柄到叶尖，再沿右缘回来。左右两缘的裂与齿各取一次随机，所以不对称。 */
export function leafOutline(f: LeafForm, rng?: Rng): Pt[] {
	const bend = bender(f);
	const L = f.length;
	const left = edge(f, rng).map(({ t, hw }) => bend([t * L, hw]));
	const right = edge(f, rng).map(({ t, hw }) => bend([t * L, -hw]));
	return [bend([0, 0]), ...left, bend([L, 0]), ...right.reverse()];
}

/** 一片叶的全部形，叶柄在原点。 */
export function leafShapes(f: LeafForm, p: LeafPaint, rng?: Rng): { shapes: Shape[]; r: number } {
	const bend = bender(f);
	const L = f.length;
	const w = p.w ?? 0.9;
	const shapes: Shape[] = [];
	const stalk = f.stalk ?? 0;
	if (stalk > 0) {
		shapes.push({
			path: taper(
				[
					[-stalk, 0],
					[-stalk * 0.4, f.width * 0.02],
					[f.length * 0.08, 0],
				],
				[f.width * 0.09, f.width * 0.08, f.width * 0.05],
				{ tip: 0.5 },
			),
			role: 'body',
			color: p.stalk ?? 'leaf-deep',
		});
	}
	const sharp = f.serrate || f.lobes;
	shapes.push({
		path: blob(leafOutline(f, rng), sharp ? 0.55 : 0.9),
		role: 'body',
		color: p.back ? 'leaf-back' : 'leaf',
		edge: 'leaf-edge',
		w,
	});
	if (p.halfTint && !p.back) {
		const half: Pt[] = [];
		for (let i = 0; i <= 8; i++) {
			const t = 0.04 + (i / 8) * 0.88;
			half.push(bend([t * L, profile(f, t) * 0.72 * (t > 0.8 ? (1 - t) / 0.2 : 1)]));
		}
		for (let i = 8; i >= 0; i--)
			half.push(bend([(0.04 + (i / 8) * 0.88) * L, profile(f, 0.5) * 0.04]));
		shapes.push({ path: blob(half, 0.7), role: 'tint', color: 'leaf-deep' });
	}
	const veinColor: ColorKey = p.back ? 'leaf-deep' : 'vein';
	shapes.push({
		path: strokes([[0, 0.3, 0.6, 0.93].map((t) => bend([t * L, 0]))]),
		role: 'vein',
		color: veinColor,
		w: w * 0.7,
	});
	const pairs = p.veins ?? 0;
	if (pairs > 0) {
		const lines: Pt[][] = [];
		for (let i = 1; i <= pairs; i++) {
			const t = 0.1 + (0.72 * i) / (pairs + 1);
			const t2 = Math.min(0.95, t + 0.16);
			for (const side of [1, -1]) {
				lines.push([
					bend([t * L, 0]),
					bend([(t + t2) * 0.5 * L, side * profile(f, t) * 0.45]),
					bend([t2 * L, side * profile(f, t2) * 0.78]),
				]);
			}
		}
		shapes.push({ path: strokes(lines), role: 'vein', color: veinColor, w: w * 0.45 });
	}
	return { shapes, r: radius(shapes) };
}

/** 一个裂片：方向（弧度，相对叶轴，负值在上侧）、长、宽。 */
export interface Lobe {
	angle: number;
	length: number;
	width: number;
}

export interface PalmateForm {
	/** 从一侧到另一侧依次排列的裂片。 */
	lobes: Lobe[];
	/** 裂片之间凹进去的深浅：缺口离叶基的距离，按最短裂片的比例。 */
	sinus: number;
	/** 裂片尖的形：pointed 尖（牡丹、芙蓉、菊），round 圆钝。 */
	tips?: 'pointed' | 'round';
	stalk?: number;
}

/** 掌状或三裂的叶：牡丹的小叶、芙蓉叶、菊叶都由几个裂片拼成。叶柄在原点，叶轴沿 +x。 */
export function palmateOutline(f: PalmateForm, rng?: Rng): Pt[] {
	const pts: Pt[] = [[0, 0]];
	const minLen = Math.min(...f.lobes.map((l) => l.length));
	f.lobes.forEach((lobe, i) => {
		const dir: Pt = [Math.cos(lobe.angle), Math.sin(lobe.angle)];
		const n: Pt = [-dir[1], dir[0]];
		const at = (t: number, side: number): Pt => [
			dir[0] * lobe.length * t + n[0] * side * lobe.width * 0.5,
			dir[1] * lobe.length * t + n[1] * side * lobe.width * 0.5,
		];
		const j = rng ? rng.range(0.92, 1.08) : 1;
		if (i === 0) pts.push(at(0.28, -0.75));
		pts.push(at(0.6 * j, -1), at(f.tips === 'round' ? 0.97 : 0.9, -0.38));
		pts.push(at(1.02 * j, 0));
		pts.push(at(f.tips === 'round' ? 0.97 : 0.9, 0.38), at(0.6 * j, 1));
		const next = f.lobes[i + 1];
		if (next) {
			const mid = (lobe.angle + next.angle) / 2;
			const d = minLen * f.sinus;
			pts.push([Math.cos(mid) * d, Math.sin(mid) * d]);
		} else pts.push(at(0.28, 0.75));
	});
	return pts;
}

export function palmateShapes(
	f: PalmateForm,
	p: LeafPaint,
	rng?: Rng,
): { shapes: Shape[]; r: number } {
	const w = p.w ?? 0.9;
	const outline = palmateOutline(f, rng);
	const shapes: Shape[] = [];
	const stalk = f.stalk ?? 0;
	const span = Math.max(...f.lobes.map((l) => l.width));
	if (stalk > 0) {
		shapes.push({
			path: taper(
				[
					[-stalk, 0],
					[span * 0.05, 0],
				],
				[span * 0.07, span * 0.05],
				{ tip: 0.5 },
			),
			role: 'body',
			color: p.stalk ?? 'leaf-deep',
		});
	}
	shapes.push({
		path: blob(outline, f.tips === 'round' ? 0.9 : 0.6),
		role: 'body',
		color: p.back ? 'leaf-back' : 'leaf',
		edge: 'leaf-edge',
		w,
	});
	if (p.halfTint && !p.back) {
		// 分染：每个裂片沿主脉的一侧染深，像阴阳叶的一半。
		for (const lobe of f.lobes) {
			const dir: Pt = [Math.cos(lobe.angle), Math.sin(lobe.angle)];
			const n: Pt = [-dir[1], dir[0]];
			const at = (t: number, side: number): Pt => [
				dir[0] * lobe.length * t + n[0] * side * lobe.width * 0.5,
				dir[1] * lobe.length * t + n[1] * side * lobe.width * 0.5,
			];
			shapes.push({
				path: blob(
					[at(0.08, 0), at(0.45, -0.62), at(0.85, -0.2), at(0.9, 0), at(0.45, -0.05)],
					0.8,
				),
				role: 'tint',
				color: 'leaf-deep',
			});
		}
	}
	const veinColor: ColorKey = p.back ? 'leaf-deep' : 'vein';
	shapes.push({
		path: strokes(
			f.lobes.map((lobe) => [
				[0, 0],
				[Math.cos(lobe.angle) * lobe.length * 0.85, Math.sin(lobe.angle) * lobe.length * 0.85],
			]),
		),
		role: 'vein',
		color: veinColor,
		w: w * 0.6,
	});
	return { shapes, r: radius(shapes) };
}
