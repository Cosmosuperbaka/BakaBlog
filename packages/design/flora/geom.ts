/** 折枝花用的平面几何：点、路径与「有粗细的线」。 */

import { num } from '../svg.ts';

export type Pt = readonly [number, number];

export const add = (a: Pt, b: Pt): Pt => [a[0] + b[0], a[1] + b[1]];
export const sub = (a: Pt, b: Pt): Pt => [a[0] - b[0], a[1] - b[1]];
export const mul = (a: Pt, k: number): Pt => [a[0] * k, a[1] * k];
export const len = (a: Pt): number => Math.hypot(a[0], a[1]);
export const dist = (a: Pt, b: Pt): number => Math.hypot(a[0] - b[0], a[1] - b[1]);
export const lerp = (a: Pt, b: Pt, t: number): Pt => [
	a[0] + (b[0] - a[0]) * t,
	a[1] + (b[1] - a[1]) * t,
];
export const norm = (a: Pt): Pt => {
	const l = len(a) || 1;
	return [a[0] / l, a[1] / l];
};
/** 左手法向（y 轴朝下的屏幕坐标里，沿前进方向看是左边）。 */
export const perp = (a: Pt): Pt => [a[1], -a[0]];
/** 角度 a（弧度，0 朝右，正值顺时针，因为 y 朝下）方向上长 r 的向量。 */
export const polar = (a: number, r = 1): Pt => [Math.cos(a) * r, Math.sin(a) * r];
export const angleOf = (a: Pt): number => Math.atan2(a[1], a[0]);
export const rotate = (a: Pt, t: number): Pt => {
	const c = Math.cos(t);
	const s = Math.sin(t);
	return [a[0] * c - a[1] * s, a[0] * s + a[1] * c];
};
export const deg = (d: number): number => (d * Math.PI) / 180;

type Cmd =
	| { c: 'M' | 'L'; p: [Pt] }
	| { c: 'Q'; p: [Pt, Pt] }
	| { c: 'C'; p: [Pt, Pt, Pt] }
	| { c: 'Z'; p: [] };

/** 记录下来的路径。坐标保留为数，直到写出时才取整，所以整幅图可以先算完再统一缩放。 */
export class Path {
	readonly cmds: Cmd[] = [];
	M(p: Pt): this {
		this.cmds.push({ c: 'M', p: [p] });
		return this;
	}
	L(p: Pt): this {
		this.cmds.push({ c: 'L', p: [p] });
		return this;
	}
	Q(a: Pt, p: Pt): this {
		this.cmds.push({ c: 'Q', p: [a, p] });
		return this;
	}
	C(a: Pt, b: Pt, p: Pt): this {
		this.cmds.push({ c: 'C', p: [a, b, p] });
		return this;
	}
	Z(): this {
		this.cmds.push({ c: 'Z', p: [] });
		return this;
	}
	/** 把另一条路径接在后面（它的 M 照样保留，成为一个新的子路径）。 */
	append(other: Path): this {
		this.cmds.push(...other.cmds);
		return this;
	}
	map(f: (p: Pt) => Pt): Path {
		const out = new Path();
		for (const cmd of this.cmds) out.cmds.push({ c: cmd.c, p: cmd.p.map(f) } as Cmd);
		return out;
	}
	/** 控制点的外包框，是曲线真实外包框的上界，拿来判断出不出画框足够了。 */
	bounds(): Box {
		const box = emptyBox();
		for (const cmd of this.cmds) for (const p of cmd.p) growBox(box, p);
		return box;
	}
	/**
	 * 写成 d 属性。用相对坐标；平滑曲线上前后两段的控制点关于接点对称，后一段改写成 s 省掉一个点。
	 * 这两样加起来，同样的精度下比直接写绝对坐标短一半左右。
	 */
	d(digits = 1): string {
		const k = 10 ** digits;
		const snap = (p: Pt): Pt => [Math.round(p[0] * k) / k, Math.round(p[1] * k) / k];
		const rel = (p: Pt, cur: Pt) => `${num(p[0] - cur[0], digits)} ${num(p[1] - cur[1], digits)}`;
		let out = '';
		let cur: Pt = [0, 0];
		let start: Pt = [0, 0];
		let lastCtrl: Pt | null = null;
		for (const cmd of this.cmds) {
			if (cmd.c === 'Z') {
				out += 'z';
				cur = start;
				lastCtrl = null;
				continue;
			}
			const pts = cmd.p.map(snap);
			const end = pts[pts.length - 1] as Pt;
			if (cmd.c === 'M') {
				out += `M${num(end[0], digits)} ${num(end[1], digits)}`;
				start = end;
				lastCtrl = null;
			} else if (cmd.c === 'C') {
				const [a, b] = pts as [Pt, Pt, Pt];
				const tol = 1.5 / k;
				const mirrored =
					lastCtrl !== null &&
					Math.abs(2 * cur[0] - lastCtrl[0] - a[0]) <= tol &&
					Math.abs(2 * cur[1] - lastCtrl[1] - a[1]) <= tol;
				out += mirrored
					? `s${rel(b, cur)} ${rel(end, cur)}`
					: `c${pts.map((p) => rel(p, cur)).join(' ')}`;
				lastCtrl = b;
			} else {
				out += cmd.c.toLowerCase() + pts.map((p) => rel(p, cur)).join(' ');
				lastCtrl = null;
			}
			cur = end;
		}
		return out.replace(/ -/g, '-');
	}
}

export interface Box {
	x0: number;
	y0: number;
	x1: number;
	y1: number;
}
export const emptyBox = (): Box => ({ x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity });
export function growBox(box: Box, p: Pt, r = 0): void {
	box.x0 = Math.min(box.x0, p[0] - r);
	box.y0 = Math.min(box.y0, p[1] - r);
	box.x1 = Math.max(box.x1, p[0] + r);
	box.y1 = Math.max(box.y1, p[1] + r);
}
export function mergeBox(box: Box, other: Box): void {
	box.x0 = Math.min(box.x0, other.x0);
	box.y0 = Math.min(box.y0, other.y0);
	box.x1 = Math.max(box.x1, other.x1);
	box.y1 = Math.max(box.y1, other.y1);
}

/**
 * 过一串点画平滑曲线（Catmull-Rom 转三次贝塞尔）。tension 越小转折越硬：
 * 梅枝要折角，取小值；草茎与花瓣取 1 左右。
 */
export function smoothThrough(path: Path, pts: readonly Pt[], tension = 1, closed = false): Path {
	const n = pts.length;
	if (n < 2) return path;
	const at = (i: number): Pt =>
		closed ? (pts[(i + n) % n] as Pt) : (pts[Math.max(0, Math.min(n - 1, i))] as Pt);
	const segs = closed ? n : n - 1;
	const k = tension / 6;
	for (let i = 0; i < segs; i++) {
		const p0 = at(i - 1);
		const p1 = at(i);
		const p2 = at(i + 1);
		const p3 = at(i + 2);
		path.C(add(p1, mul(sub(p2, p0), k)), sub(p2, mul(sub(p3, p1), k)), p2);
	}
	return path;
}

/** 闭合的平滑轮廓。 */
export function blob(pts: readonly Pt[], tension = 1): Path {
	const path = new Path().M(pts[0] as Pt);
	return smoothThrough(path, pts, tension, true).Z();
}

/** 沿折线按弧长取点，t 在 0 到 1 之间。返回位置与切向。 */
export function along(pts: readonly Pt[], t: number): { p: Pt; dir: Pt } {
	let total = 0;
	for (let i = 1; i < pts.length; i++) total += dist(pts[i - 1] as Pt, pts[i] as Pt);
	let target = Math.max(0, Math.min(1, t)) * total;
	for (let i = 1; i < pts.length; i++) {
		const a = pts[i - 1] as Pt;
		const b = pts[i] as Pt;
		const d = dist(a, b);
		if (target <= d || i === pts.length - 1) {
			return { p: lerp(a, b, d === 0 ? 0 : Math.min(1, target / d)), dir: norm(sub(b, a)) };
		}
		target -= d;
	}
	return { p: pts[0] as Pt, dir: [1, 0] };
}

export function polylineLength(pts: readonly Pt[]): number {
	let total = 0;
	for (let i = 1; i < pts.length; i++) total += dist(pts[i - 1] as Pt, pts[i] as Pt);
	return total;
}

export interface TaperOptions {
	/** 曲线的软硬，见 smoothThrough。 */
	tension?: number;
	/** 起端是平切口（入画的一端、折断处）还是圆头。 */
	flatStart?: boolean;
	/** 梢头尖出去的长度，按末端宽度的倍数计。 */
	tip?: number;
}

/**
 * 有粗细变化的线：沿脊线两侧按各点宽度外扩，得到一个闭合的形。
 * 枝、茎、叶柄、花丝都用它，起笔收笔与转折处的顿挫靠各点的宽度给出。
 */
export function taper(
	spine: readonly Pt[],
	widths: readonly number[],
	options: TaperOptions = {},
): Path {
	const { tension = 1, flatStart = true, tip = 1.2 } = options;
	const n = spine.length;
	const left: Pt[] = [];
	const right: Pt[] = [];
	for (let i = 0; i < n; i++) {
		const prev = spine[Math.max(0, i - 1)] as Pt;
		const next = spine[Math.min(n - 1, i + 1)] as Pt;
		const normal = perp(norm(sub(next, prev)));
		const half = (widths[i] ?? 0) / 2;
		left.push(add(spine[i] as Pt, mul(normal, half)));
		right.push(sub(spine[i] as Pt, mul(normal, half)));
	}
	const endDir = norm(sub(spine[n - 1] as Pt, spine[n - 2] as Pt));
	const endPt = add(spine[n - 1] as Pt, mul(endDir, (widths[n - 1] ?? 0) * tip));
	const path = new Path().M(left[0] as Pt);
	smoothThrough(path, [...left, endPt], tension);
	smoothThrough(path, [endPt, ...right.reverse()], tension);
	if (flatStart) return path.Z();
	const startDir = norm(sub(spine[0] as Pt, spine[1] as Pt));
	const cap = add(spine[0] as Pt, mul(startDir, (widths[0] ?? 0) * 0.5));
	const r0 = right[right.length - 1] as Pt;
	return path
		.Q(add(r0, mul(startDir, (widths[0] ?? 0) * 0.5)), cap)
		.Q(add(left[0] as Pt, mul(startDir, (widths[0] ?? 0) * 0.5)), left[0] as Pt);
}

/** 弧线：从 a 到 b，向左（正 bend）或向右鼓出 bend 倍弦长，取 n 个点。 */
export function arcPts(a: Pt, b: Pt, bend: number, n = 6): Pt[] {
	const chord = sub(b, a);
	const normal = perp(chord);
	const out: Pt[] = [];
	for (let i = 0; i <= n; i++) {
		const t = i / n;
		out.push(add(lerp(a, b, t), mul(normal, bend * 4 * t * (1 - t))));
	}
	return out;
}
