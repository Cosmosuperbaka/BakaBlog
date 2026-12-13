/**
 * 花瓣：先在瓣自己的平面上定出形（u 沿瓣长，v 沿瓣宽），再按它在花上的位置与仰角放进三维，
 * 最后按观看的角度投到画面上。正面、侧面、半开、花苞都由同一套瓣形换不同的姿态得到，
 * 前后遮挡靠按深度排序，所以侧面的花前瓣自然盖住后瓣与花心。
 */

import type { Rng } from '../seed.ts';
import type { Pt } from './geom.ts';

export type Tip = 'round' | 'point' | 'notch' | 'ruffle' | 'fringe';

export interface PetalForm {
	length: number;
	width: number;
	/** 最宽处在瓣长的哪里，0 到 1。 */
	widest?: number;
	/** 丰满程度：0.4 左右近圆，1 左右是尖的梭形。 */
	fullness?: number;
	/** 瓣根（瓣爪）的宽度，按瓣宽的比例。 */
	base?: number;
	tip?: Tip;
	/** ruffle、fringe 的齿的深浅，按瓣长的比例。 */
	teeth?: number;
	/** 每侧取几个点。小图用得少，省体积。 */
	points?: number;
}

const halfWidth = (f: PetalForm, t: number): number => {
	const widest = f.widest ?? 0.6;
	const p = Math.log(0.5) / Math.log(widest);
	const s = Math.sin(Math.PI * t ** p) ** (f.fullness ?? 0.6);
	return (f.width / 2) * Math.max(s, (f.base ?? 0.15) * (1 - t));
};

/** 瓣的轮廓，闭合，从瓣根右侧出发经瓣尖回到左侧。rng 只给齿用。 */
export function petalOutline(f: PetalForm, rng?: Rng): Pt[] {
	const n = f.points ?? (f.tip === 'ruffle' || f.tip === 'fringe' ? 14 : 3);
	const L = f.length;
	const right: Pt[] = [];
	// 尖瓣的两侧早一点收住，瓣尖单独一点，曲线才收成干净的尖，不起钩。
	const end = f.tip === 'point' ? 0.9 : 0.97;
	for (let i = 0; i <= n; i++) {
		const t = (i / n) * end;
		right.push([t * L, halfWidth(f, t)]);
	}
	const left = right.map(([u, v]) => [u, -v] as Pt).reverse();
	const tipU = f.tip === 'notch' ? L * 0.9 : f.tip === 'point' ? L * 1.03 : L;
	let pts: Pt[] = [...right, [tipU, 0], ...left];
	if ((f.tip === 'ruffle' || f.tip === 'fringe') && rng) {
		// 齿沿外法向起伏：只在瓣的上半截，越近瓣尖越深。
		const depth = (f.teeth ?? (f.tip === 'fringe' ? 0.12 : 0.06)) * L;
		const from = f.tip === 'fringe' ? 0.75 : 0.5;
		const cu = L * 0.5;
		pts = pts.map(([u, v], i) => {
			const t = u / L;
			if (t < from) return [u, v];
			const k = (t - from) / (1 - from);
			const out = i % 2 === 0 ? 1 : -1;
			const amp = depth * k * out * rng.range(0.5, 1.2);
			const nx = u - cu;
			const l = Math.hypot(nx, v) || 1;
			return [u + (nx / l) * amp, v + (v / l) * amp];
		});
	}
	return pts;
}

/**
 * 分染的色层。root：从瓣根往上染到 amount 处（梅、桃、牡丹）；tip：从瓣尖往下染（荷）。
 */
export function petalTint(f: PetalForm, region: 'root' | 'tip', amount: number): Pt[] {
	const L = f.length;
	const pts: Pt[] = [];
	const n = 3;
	if (region === 'root') {
		for (let i = 0; i <= n; i++) {
			const t = (i / n) * amount;
			pts.push([t * L, halfWidth(f, t) * 0.78]);
		}
		pts.push([(amount + 0.12) * L, 0]);
		for (let i = n; i >= 0; i--) {
			const t = (i / n) * amount;
			pts.push([t * L, -halfWidth(f, t) * 0.78]);
		}
		return pts;
	}
	const from = 1 - amount;
	for (let i = 0; i <= n; i++) {
		const t = from + (i / n) * (0.97 - from);
		pts.push([t * L, halfWidth(f, t) * 0.82]);
	}
	pts.push([L * (f.tip === 'point' ? 1.0 : 0.97), 0]);
	for (let i = n; i >= 0; i--) {
		const t = from + (i / n) * (0.97 - from);
		pts.push([t * L, -halfWidth(f, t) * 0.82]);
	}
	pts.push([(from + 0.1) * L, 0]);
	return pts;
}

/** 花脉：从瓣根散开的几条细线。 */
export function petalVeins(f: PetalForm, count: number, reach = 0.72): Pt[][] {
	const L = f.length;
	const out: Pt[][] = [];
	for (let k = 0; k < count; k++) {
		const frac = count === 1 ? 0 : (k / (count - 1)) * 2 - 1;
		const line: Pt[] = [];
		for (let i = 0; i <= 3; i++) {
			const t = 0.08 + (i / 3) * (reach - 0.08 - Math.abs(frac) * 0.12);
			line.push([t * L, halfWidth(f, t) * frac * 0.62]);
		}
		out.push(line);
	}
	return out;
}

/** 瓣在花上的姿态。花轴朝观看者（+z），θ 是绕花轴的方位。 */
export interface Pose {
	theta: number;
	/** 仰角（弧度）：0 平展，正值向花轴合拢，负值向后反卷。 */
	lift: number;
	/** 仰角沿瓣长的变化：正值瓣尖内扣，负值瓣尖外翻。 */
	curl?: number;
	/** 瓣根离花轴的距离。 */
	r0?: number;
	/** 瓣根的高度：重瓣的内层从更高处长出。 */
	z0?: number;
	/** 横向的凹度：正值两边翘起，像一只小勺。 */
	cup?: number;
}

/** 看花的角度：tilt 是花轴向画面上方倾倒的角度（0 是正面，接近 90° 是侧面），turn 再在画面里转。 */
export interface View {
	tilt: number;
	turn: number;
}

export interface Projected {
	p: Pt;
	/** 越大越靠近观看者。 */
	depth: number;
}

type V3 = [number, number, number];

/** 返回把瓣平面上的 (u, v) 投到画面上的函数。 */
export function placer(f: PetalForm, pose: Pose, view: View): (uv: Pt) => Projected {
	const { theta, lift, curl = 0, r0 = 0, z0 = 0, cup = 0 } = pose;
	const ct = Math.cos(theta);
	const st = Math.sin(theta);
	const steps = 10;
	const reach = f.length * 1.1;
	const spine: V3[] = [[r0 * ct, r0 * st, z0]];
	const phiAt = (s: number) => lift + curl * (s / f.length);
	for (let k = 0; k < steps; k++) {
		const s = ((k + 0.5) / steps) * reach;
		const phi = phiAt(s);
		const ds = reach / steps;
		const prev = spine[k] as V3;
		spine.push([
			prev[0] + ct * Math.cos(phi) * ds,
			prev[1] + st * Math.cos(phi) * ds,
			prev[2] + Math.sin(phi) * ds,
		]);
	}
	const half = f.width / 2;
	return ([u, v]) => {
		const x = Math.max(0, Math.min(steps - 1e-6, (u / reach) * steps));
		const k = Math.floor(x);
		const a = spine[k] as V3;
		const b = spine[k + 1] as V3;
		const w = x - k;
		const phi = phiAt(u);
		const c = cup * (v / half) ** 2 * half;
		const P: V3 = [
			a[0] + (b[0] - a[0]) * w - st * v - ct * Math.sin(phi) * c,
			a[1] + (b[1] - a[1]) * w + ct * v - st * Math.sin(phi) * c,
			a[2] + (b[2] - a[2]) * w + Math.cos(phi) * c,
		];
		return project(P[0], P[1], P[2], view);
	};
}

/** 花的三维坐标投到画面上。 */
export function project(x: number, y: number, z: number, view: View): Projected {
	const cv = Math.cos(view.tilt);
	const sv = Math.sin(view.tilt);
	const yy = y * cv - z * sv;
	const cr = Math.cos(view.turn);
	const sr = Math.sin(view.turn);
	return { p: [x * cr - yy * sr, x * sr + yy * cr], depth: y * sv + z * cv };
}

export function signedArea(pts: readonly Pt[]): number {
	let a = 0;
	for (let i = 0; i < pts.length; i++) {
		const p = pts[i] as Pt;
		const q = pts[(i + 1) % pts.length] as Pt;
		a += p[0] * q[1] - q[0] * p[1];
	}
	return a / 2;
}
