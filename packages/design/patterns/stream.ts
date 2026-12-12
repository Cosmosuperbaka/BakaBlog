/**
 * 流水：参照光琳《红白梅图》那条河。群青到墨的一条宽带，带内是泥金的回旋水线，
 * 水线成束地走，束与束之间留出空水；几束线在同一处卷成涡，一圈套一圈。
 *
 * 两种走势：fall 是首屏上自上而下、弯着穿过屏风的一段；span 是页脚处横贯的一段。
 * 两段共用同一套画法与比例，只是河道的走向与长短不同，看上去是同一条河。
 */

import { createRng, type Rng } from '../seed.ts';
import { type Drawing, escapeXml, num, uid } from '../svg.ts';
import { type Pt, simplify, smooth } from './geom.ts';

export type StreamKind = 'fall' | 'span';

/** 写死色值的模式要用的三种颜色，取自 tokens.css 的 --water-a、--water-b、--gilt。 */
export interface StreamPaint {
	waterA: string;
	waterB: string;
	gilt: string;
}

export interface StreamOptions {
	kind: StreamKind;
	seed?: string;
	/** 给出时输出写死色值、不依赖外部样式的图（分享图用）。 */
	paint?: StreamPaint;
}

interface Course {
	width: number;
	height: number;
	/** 河道中线，t 从 0 到 1，两端各伸出画框一点。 */
	center: (t: number) => Pt;
	/** 河道半宽。 */
	half: (t: number) => number;
	/** 一束里相邻两线的间距、涡心的半径，都按河宽的比例取，两段河才像同一条。 */
	bundles: number;
	eddies: number;
	/** 水线粗细的基准。 */
	stroke: number;
}

function course(kind: StreamKind, rng: Rng): Course {
	if (kind === 'fall') {
		const width = 600;
		const height = 1000;
		const p1 = rng.range(-0.3, 0.3);
		const p2 = rng.range(0, Math.PI * 2);
		return {
			width,
			height,
			center: (t) => [
				width *
					(0.5 +
						0.17 * Math.sin(Math.PI * 2 * (0.85 * t + 0.08) + p1) +
						0.04 * Math.sin(Math.PI * 4.2 * t + p2)),
				-50 + t * (height + 100),
			],
			// 河往下游渐宽，像从屏风深处流出来。
			half: (t) => width * 0.165 * (0.82 + 0.36 * t) * (1 + 0.07 * Math.sin(Math.PI * 3 * t + p2)),
			bundles: 3,
			eddies: 4,
			stroke: 2.2,
		};
	}
	const width = 1600;
	const height = 240;
	const p1 = rng.range(0, Math.PI * 2);
	return {
		width,
		height,
		center: (t) => [
			-60 + t * (width + 120),
			height *
				(0.5 +
					0.13 * Math.sin(Math.PI * 2 * 0.75 * t + p1) +
					0.04 * Math.sin(Math.PI * 5 * t + p1 * 2)),
		],
		half: (t) => height * 0.26 * (1 + 0.1 * Math.sin(Math.PI * 2.4 * t + p1)),
		bundles: 3,
		eddies: 3,
		stroke: 2,
	};
}

/** 中线在 t 处的单位切向与左法向。 */
function frame(c: Course, t: number): { p: Pt; tan: Pt; nor: Pt } {
	const e = 0.0015;
	const a = c.center(t - e);
	const b = c.center(t + e);
	const dx = b[0] - a[0];
	const dy = b[1] - a[1];
	const len = Math.hypot(dx, dy) || 1;
	return { p: c.center(t), tan: [dx / len, dy / len], nor: [dy / len, -dx / len] };
}

/** 河道坐标 (t, v) 落到画面上：v 从 -1 到 1 横跨河宽。 */
function place(c: Course, t: number, v: number): Pt {
	const { p, nor } = frame(c, t);
	const w = c.half(t) * v;
	return [p[0] + nor[0] * w, p[1] + nor[1] * w];
}

interface Line {
	points: Pt[];
	width: number;
}

interface Eddy {
	t: number;
	/** 卷向哪一侧：+1 往 v 增大的一侧，-1 反之。 */
	side: 1 | -1;
	/** 参与卷涡的线数，从卷向那一侧数起。 */
	take: number;
	/** 最里一圈的起始半径。 */
	r: number;
	/** 最里一圈转几圈。 */
	turns: number;
}

/** 从 p 出发、沿 d 方向起笔、绕 center 往里收的对数螺线。 */
function spiral(p: Pt, d: Pt, center: Pt, turns: number, decay: number): Pt[] {
	const ux = p[0] - center[0];
	const uy = p[1] - center[1];
	// 旋转方向取使起笔方向与来路一致的那一侧，线就从直走顺滑地卷进去。
	const sigma = -uy * d[0] + ux * d[1] >= 0 ? 1 : -1;
	const total = turns * Math.PI * 2;
	const out: Pt[] = [];
	for (let a = 0.3; a <= total; a += 0.3) {
		const k = Math.exp(-decay * a);
		const c = Math.cos(sigma * a);
		const s = Math.sin(sigma * a);
		out.push([center[0] + (ux * c - uy * s) * k, center[1] + (ux * s + uy * c) * k]);
	}
	return out;
}

function sampleLine(c: Course, from: number, to: number, v: (t: number) => number): Pt[] {
	const pts: Pt[] = [];
	const steps = Math.max(2, Math.ceil((to - from) / 0.006));
	for (let i = 0; i <= steps; i++) {
		const t = from + ((to - from) * i) / steps;
		pts.push(place(c, t, v(t)));
	}
	return pts;
}

/**
 * 一束水线：几条线一起摆动，线距时松时紧。返回每条线的位置函数。
 * 各束共用一道大的摆动（shared），自己只再摆一点，束与束就大致平行，不会绞在一起。
 */
function bundle(
	rng: Rng,
	base: number,
	count: number,
	shared: (t: number) => number,
): ((t: number) => number)[] {
	const sway = rng.range(0.03, 0.06);
	const f = rng.range(0.55, 1.2);
	const phase = rng.range(0, Math.PI * 2);
	const gap = rng.range(0.1, 0.14);
	const f2 = rng.range(1, 2.2);
	const phase2 = rng.range(0, Math.PI * 2);
	return Array.from({ length: count }, (_, j) => {
		const own = rng.range(-0.02, 0.02);
		return (t: number) => {
			const centre = base + shared(t) + sway * Math.sin(Math.PI * 2 * f * t + phase);
			const spread = gap * (1 + 0.4 * Math.sin(Math.PI * 2 * f2 * t + phase2));
			const v = centre + (j - (count - 1) / 2) * spread + own;
			return Math.max(-0.9, Math.min(0.9, v));
		};
	});
}

/** 河道中线的总长，用来把画面上的长度换算成 t。 */
function length(c: Course): number {
	let sum = 0;
	let prev = c.center(0);
	for (let i = 1; i <= 100; i++) {
		const p = c.center(i / 100);
		sum += Math.hypot(p[0] - prev[0], p[1] - prev[1]);
		prev = p;
	}
	return sum;
}

export interface StreamPlan {
	course: Course;
	/** 每束线一组，页面按组做流动与展开。 */
	groups: Line[][];
}

export function planStream(kind: StreamKind, seed = `stream:${kind}`): StreamPlan {
	const rng = createRng(seed);
	const c = course(kind, rng.fork('course'));
	const total = length(c);
	// 几束线在河宽上错开，束与束之间留出空水。
	const slots = Array.from({ length: c.bundles }, (_, i) => -0.8 + (1.6 * (i + 0.5)) / c.bundles);
	const eddyRng = rng.fork('eddies');
	const sharedPhase = rng.range(0, Math.PI * 2);
	const shared = (t: number) => 0.09 * Math.sin(Math.PI * 2 * 0.7 * t + sharedPhase);
	const owners = Array.from({ length: c.eddies }, (_, i) => i % c.bundles);
	const groups: Line[][] = [];
	slots.forEach((slot, b) => {
		const br = rng.fork(`bundle${b}`);
		const count = br.int(2, 3);
		const vs = bundle(br, slot + br.range(-0.06, 0.06), count, shared);
		// 这一束上的涡：t 错开，卷向留得出地方的一侧。
		const mine = owners.filter((o) => o === b).length;
		const eddies: Eddy[] = [];
		for (let e = 0; e < mine; e++) {
			const t = ((e + eddyRng.range(0.3, 0.7)) / mine) * 0.8 + 0.1;
			const side: 1 | -1 = slot > 0.05 ? -1 : slot < -0.05 ? 1 : eddyRng.sign();
			eddies.push({
				t,
				side,
				take: Math.min(count, eddyRng.int(2, 3)),
				r: c.half(t) * eddyRng.range(0.15, 0.22),
				turns: eddyRng.range(1.2, 1.55),
			});
		}
		eddies.sort((x, y) => x.t - y.t);
		const lines: Line[] = [];
		const lead = br.int(0, count - 1);
		vs.forEach((v, j) => {
			const width = c.stroke * br.range(0.6, 1.25) * (j === lead ? 1.45 : 1);
			let from = 0;
			for (const e of eddies) {
				const inner = e.side === 1 ? count - 1 : 0;
				const rank = e.side === 1 ? count - 1 - j : j;
				if (rank >= e.take) continue;
				const innerV = vs[inner] as (t: number) => number;
				const h = c.half(e.t);
				// 外圈半径 = 内圈半径 + 与最里一条线的间距；放不下就把涡缩小，再放不下就不卷。
				const spreadV = Math.abs(v(e.t) - innerV(e.t));
				const room = (0.96 - Math.abs(innerV(e.t) + (e.side * e.r) / h)) * h;
				const r = Math.min(e.r, room - spreadV * h);
				if (r < 4) continue;
				const pts = sampleLine(c, from, e.t, v);
				const a = pts[pts.length - 2] as Pt;
				const p = pts[pts.length - 1] as Pt;
				const dl = Math.hypot(p[0] - a[0], p[1] - a[1]) || 1;
				const center = place(c, e.t, innerV(e.t) + (e.side * r) / h);
				const turns = Math.max(0.45, e.turns - rank * 0.3);
				pts.push(...spiral(p, [(p[0] - a[0]) / dl, (p[1] - a[1]) / dl], center, turns, 0.15));
				lines.push({ points: pts, width });
				// 涡后面隔开一段再接着流。
				from = e.t + ((r + spreadV * h) * 2.4) / total;
			}
			if (from < 1) lines.push({ points: sampleLine(c, from, 1, v), width });
		});
		groups.push(lines);
	});
	return { course: c, groups };
}

/**
 * 一段流水。页面在构建时内联返回的 svg；颜色由 patterns.css 的类给，
 * 给了 paint 时改为写死色值，供分享图渲染。
 */
export function stream(options: StreamOptions): Drawing {
	const { kind, paint } = options;
	const seed = options.seed ?? `stream:${kind}`;
	const { course: c, groups } = planStream(kind, seed);
	const { width, height } = c;
	const grad = uid('stream', kind, seed, 'water');
	const clip = uid('stream', kind, seed, 'bank');
	const edgeA: Pt[] = [];
	const edgeB: Pt[] = [];
	for (let i = 0; i <= 60; i++) {
		edgeA.push(place(c, i / 60, 1));
		edgeB.push(place(c, 1 - i / 60, -1));
	}
	const bank = smooth(simplify([...edgeA, ...edgeB], 0.8), true);
	const band = uid('stream', kind, seed, 'band');
	const vertical = kind === 'fall';
	const stop = (offset: number, cls: string, color: string | undefined) =>
		color === undefined
			? `<stop offset="${offset}" class="${cls}"/>`
			: `<stop offset="${offset}" stop-color="${escapeXml(color)}"/>`;
	const gradient = `<linearGradient id="${grad}" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="${vertical ? 0 : width}" y2="${vertical ? height : 0}">${stop(0, 'pt-stream-a', paint?.waterA)}${stop(1, 'pt-stream-b', paint?.waterB)}</linearGradient>`;
	const lineAttrs = paint
		? `fill="none" stroke="${escapeXml(paint.gilt)}" stroke-opacity=".85" stroke-linecap="round" stroke-linejoin="round"`
		: 'class="pt-stream-lines" fill="none"';
	const body = groups
		.map((lines, i) => {
			const paths = lines
				.map(
					(line) =>
						`<path pathLength="1" stroke-width="${num(line.width)}" d="${smooth(simplify(line.points, 1.4))}"/>`,
				)
				.join('');
			// 组号只给页面的动效用；写死色值的图是静止的，不带类与变量。
			return paint ? `<g>${paths}</g>` : `<g class="pt-stream-g" style="--pt-i:${i}">${paths}</g>`;
		})
		.join('');
	const root = paint
		? `xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"`
		: `xmlns="http://www.w3.org/2000/svg" class="pt-stream pt-stream--${kind}" aria-hidden="true" focusable="false"`;
	const svg = `<svg ${root} viewBox="0 0 ${width} ${height}"><defs>${gradient}<path id="${band}" d="${bank}"/><clipPath id="${clip}"><use href="#${band}"/></clipPath></defs><use${paint ? '' : ' class="pt-stream-band"'} href="#${band}" fill="url(#${grad})"/><g clip-path="url(#${clip})"><g ${lineAttrs}>${body}</g></g></svg>`;
	return { svg, width, height };
}
