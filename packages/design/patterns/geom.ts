/** 纹样生成器共用的几何与路径写法。 */

import { num } from '../svg.ts';

export type Pt = readonly [number, number];

/** 先把绝对坐标取整到一位小数，再求差：相对坐标逐段累加也不会漂。 */
function snap(p: Pt): Pt {
	return [Number(num(p[0])), Number(num(p[1]))];
}

/** 数的紧凑写法：去掉整数部分的 0，`0.5` 写成 `.5`。 */
function tight(value: number): string {
	return num(value).replace(/^(-?)0\./, '$1.');
}

/** 把一串数紧凑地连起来：负号或前一个数里已经有小数点时，后面的点本身就能分隔，省掉空格。 */
export function joinNums(values: readonly number[]): string {
	let out = '';
	for (const value of values) {
		const text = tight(value);
		const prev = out.slice(out.lastIndexOf(' ') + 1);
		const glue =
			out === '' ||
			/[a-zA-Z]$/.test(out) ||
			text.startsWith('-') ||
			(text.startsWith('.') && /\.\d*$/.test(out) && !/[eE]/.test(prev))
				? ''
				: ' ';
		out += glue + text;
	}
	return out;
}

/** 两个数紧凑地写在一起。 */
export function pair(x: number, y: number): string {
	return joinNums([x, y]);
}

/** 闭合多边形：`M x y l dx dy … z`。 */
export function polygon(points: readonly Pt[]): string {
	const pts = points.map(snap);
	const first = pts[0];
	if (!first) return '';
	const deltas: number[] = [];
	for (let i = 1; i < pts.length; i++) {
		const a = pts[i - 1] as Pt;
		const b = pts[i] as Pt;
		deltas.push(b[0] - a[0], b[1] - a[1]);
	}
	return `M${pair(first[0], first[1])}l${joinNums(deltas)}z`;
}

/**
 * 过一串点的平滑曲线：以每个点为控制点、相邻两点的中点为落点，连成二次曲线。
 * 曲线经过首尾两点与各段中点，不经过中间的点，换来的是处处光滑且字节很省。
 */
export function smooth(points: readonly Pt[], closed = false): string {
	const pts = points.map(snap);
	const n = pts.length;
	if (n < 2) return '';
	const mid = (a: Pt, b: Pt): Pt => snap([(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]);
	if (closed) {
		const start = mid(pts[n - 1] as Pt, pts[0] as Pt);
		const values: number[] = [];
		let cur = start;
		for (let i = 0; i < n; i++) {
			const ctrl = pts[i] as Pt;
			const end = mid(ctrl, pts[(i + 1) % n] as Pt);
			values.push(ctrl[0] - cur[0], ctrl[1] - cur[1], end[0] - cur[0], end[1] - cur[1]);
			cur = end;
		}
		return `M${pair(start[0], start[1])}q${joinNums(values)}z`;
	}
	const first = pts[0] as Pt;
	const head = `M${pair(first[0], first[1])}`;
	const second = pts[1] as Pt;
	if (n === 2) return `${head}l${pair(second[0] - first[0], second[1] - first[1])}`;
	const values: number[] = [];
	let cur = first;
	for (let i = 1; i < n - 1; i++) {
		const ctrl = pts[i] as Pt;
		const end = i === n - 2 ? (pts[n - 1] as Pt) : mid(ctrl, pts[i + 1] as Pt);
		values.push(ctrl[0] - cur[0], ctrl[1] - cur[1], end[0] - cur[0], end[1] - cur[1]);
		cur = end;
	}
	return `${head}q${joinNums(values)}`;
}

/** 道格拉斯-普克抽稀：去掉偏离折线不到 tolerance 的点。 */
export function simplify(points: readonly Pt[], tolerance: number): Pt[] {
	if (points.length < 3) return [...points];
	const keep = new Uint8Array(points.length);
	keep[0] = 1;
	keep[points.length - 1] = 1;
	const stack: [number, number][] = [[0, points.length - 1]];
	while (stack.length > 0) {
		const [a, b] = stack.pop() as [number, number];
		const pa = points[a] as Pt;
		const pb = points[b] as Pt;
		const dx = pb[0] - pa[0];
		const dy = pb[1] - pa[1];
		const len = Math.hypot(dx, dy) || 1;
		let worst = -1;
		let at = -1;
		for (let i = a + 1; i < b; i++) {
			const p = points[i] as Pt;
			const dist = Math.abs((p[0] - pa[0]) * dy - (p[1] - pa[1]) * dx) / len;
			if (dist > worst) {
				worst = dist;
				at = i;
			}
		}
		if (worst > tolerance) {
			keep[at] = 1;
			stack.push([a, at], [at, b]);
		}
	}
	return points.filter((_, i) => keep[i] === 1);
}

export interface Box {
	x0: number;
	y0: number;
	x1: number;
	y1: number;
}

export function bounds(points: readonly Pt[]): Box {
	let x0 = Number.POSITIVE_INFINITY;
	let y0 = Number.POSITIVE_INFINITY;
	let x1 = Number.NEGATIVE_INFINITY;
	let y1 = Number.NEGATIVE_INFINITY;
	for (const [x, y] of points) {
		x0 = Math.min(x0, x);
		y0 = Math.min(y0, y);
		x1 = Math.max(x1, x);
		y1 = Math.max(y1, y);
	}
	return { x0, y0, x1, y1 };
}

/**
 * 平铺素材的无缝做法：图形画在环面上，越过画框边的图形在对边再画一份。
 * 画框宽高取整数，平移后的坐标取整到一位小数时与原图形逐点对齐，测试据此判定无缝。
 */
export function wrap(points: readonly Pt[], width: number, height: number): Pt[][] {
	return wrapOffsets(bounds(points), width, height).map(([dx, dy]) =>
		points.map(([x, y]) => [x + dx, y + dy] as const),
	);
}

/** 一个外包框在环面上需要画的几处平移量（总含 0 0）。 */
export function wrapOffsets(box: Box, width: number, height: number): Pt[] {
	const out: Pt[] = [];
	for (const dx of [0, -width, width]) {
		for (const dy of [0, -height, height]) {
			if (box.x1 + dx < 0 || box.x0 + dx > width || box.y1 + dy < 0 || box.y0 + dy > height) {
				continue;
			}
			out.push([dx, dy]);
		}
	}
	return out;
}

/** 绕原点转 angle 弧度。 */
export function rotate([x, y]: Pt, angle: number): Pt {
	const c = Math.cos(angle);
	const s = Math.sin(angle);
	return [x * c - y * s, x * s + y * c];
}

/**
 * 不带颜色的蒙版素材：只用透明度说话，颜色由 CSS 给。
 * stretch 为真时允许拉伸：印面要贴合宽高比各不相同的元素，按比例缩放会在两边留空。
 */
export function maskSvg(width: number, height: number, body: string, stretch = false): string {
	const fit = stretch ? ' preserveAspectRatio="none"' : '';
	return `<svg xmlns="http://www.w3.org/2000/svg" aria-hidden="true" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}"${fit}>${body}</svg>\n`;
}

/** 透明度的写法：两位小数，去掉前导 0。 */
export function alpha(value: number): string {
	return num(Math.min(1, Math.max(0, value)), 2).replace(/^0\./, '.');
}
