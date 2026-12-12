/**
 * 由一圈圈花瓣与花心拼出一朵花（或一个花苞）。所有部件先放进三维再投影，按深度从远到近画，
 * 遮挡关系因此对设色与白描都成立。结果是以花托为原点的一组形，可以放进 defs 反复使用。
 */

import type { Rng } from '../seed.ts';
import { blob, Path, type Pt, smoothThrough } from './geom.ts';
import type { ColorKey } from './paint.ts';
import {
	type PetalForm,
	type Pose,
	petalOutline,
	petalTint,
	petalVeins,
	placer,
	project,
	signedArea,
	type View,
} from './petal.ts';
import { radius, type Shape } from './scene.ts';

export interface RingColors {
	body: ColorKey;
	edge?: ColorKey;
	/** 分染色。 */
	tint?: ColorKey;
	/** 看到瓣背时的颜色；不给就和正面一样，只是不染。 */
	back?: ColorKey;
	vein?: ColorKey;
}

export interface Ring {
	n: number;
	form: PetalForm;
	lift: number;
	curl?: number;
	cup?: number;
	r0?: number;
	z0?: number;
	/** 起始方位，按相邻两瓣夹角的比例。 */
	phase?: number;
	/** 每瓣在方位、长短、仰角上的随机差异，0 到 1。 */
	jitter?: number;
	colors: RingColors;
	/** 分染：从哪头染、染多远；opacity 小于 1 时色层半透，边缘看着不那么硬。 */
	tint?: { region: 'root' | 'tip'; amount: number; opacity?: number; back?: boolean };
	veins?: number;
	w?: number;
}

export interface Stamens {
	count: number;
	length: number;
	/** 花丝的仰角。 */
	lift: number;
	r0?: number;
	z0?: number;
	filament: ColorKey;
	anther: ColorKey;
	/** 花药的直径。 */
	dot: number;
	/** 花丝的线宽。 */
	w?: number;
}

/** 花心的一块实心盘：菊的管状花、牡丹的心皮、莲蓬。 */
export interface Disk {
	r: number;
	z0?: number;
	color: ColorKey;
	edge?: ColorKey;
	/** 盘面上的点（管状花、莲子），设色与白描都画。 */
	dots?: { count: number; color: ColorKey; size: number };
}

export interface FlowerSpec {
	rings: Ring[];
	stamens?: Stamens;
	disk?: Disk;
}

export interface Built {
	shapes: Shape[];
	/** 外接圆半径。 */
	r: number;
}

interface Layer {
	depth: number;
	shapes: Shape[];
}

const open = (pts: readonly Pt[]) => smoothThrough(new Path().M(pts[0] as Pt), pts, 1);

/** 把一组点连成若干条折线合成一个路径（花丝、花脉合在一起写，省体积）。 */
export function strokes(lines: readonly (readonly Pt[])[]): Path {
	const path = new Path();
	for (const line of lines) {
		if (line.length === 2) path.M(line[0] as Pt).L(line[1] as Pt);
		else path.append(open(line));
	}
	return path;
}

/** 一串圆点合成一个路径：零长度的线段配圆头线帽，比画圆省得多。 */
export function dots(pts: readonly Pt[]): Path {
	const path = new Path();
	for (const p of pts) path.M(p).L(p);
	return path;
}

function ringLayers(ring: Ring, view: View, rng: Rng): Layer[] {
	const layers: Layer[] = [];
	const j = ring.jitter ?? 0.3;
	for (let i = 0; i < ring.n; i++) {
		const theta = ((i + (ring.phase ?? 0) + rng.range(-0.18, 0.18) * j) / ring.n) * Math.PI * 2;
		const scale = 1 + rng.range(-0.12, 0.12) * j;
		const form: PetalForm = {
			...ring.form,
			length: ring.form.length * scale,
			width: ring.form.width * (1 + rng.range(-0.1, 0.1) * j),
		};
		const pose: Pose = {
			theta,
			lift: ring.lift + rng.range(-0.12, 0.12) * j,
			curl: ring.curl ?? 0,
			cup: ring.cup ?? 0,
			r0: ring.r0 ?? 0,
			z0: ring.z0 ?? 0,
		};
		const place = placer(form, pose, view);
		const outlineUv = petalOutline(form, rng);
		const outline = outlineUv.map((uv) => place(uv).p);
		const back = Math.sign(signedArea(outline)) !== Math.sign(signedArea(outlineUv));
		const c = ring.colors;
		const ruffled = form.tip === 'ruffle' || form.tip === 'fringe';
		const shapes: Shape[] = [
			{
				path: blob(outline, ruffled ? 0.55 : 0.9),
				role: 'body',
				color: back && c.back ? c.back : c.body,
				...(c.edge ? { edge: c.edge } : {}),
				...(ring.w === undefined ? {} : { w: ring.w }),
			},
		];
		if (ring.tint && c.tint && (!back || ring.tint.back)) {
			const tint = petalTint(form, ring.tint.region, ring.tint.amount).map((uv) => place(uv).p);
			shapes.push({
				path: blob(tint, 0.9),
				role: 'tint',
				color: c.tint,
				...(ring.tint.opacity === undefined ? {} : { opacity: ring.tint.opacity }),
			});
		}
		if (ring.veins && !back) {
			const veins = petalVeins(form, ring.veins).map((line) => line.map((uv) => place(uv).p));
			shapes.push({
				path: strokes(veins),
				role: 'vein',
				color: c.vein ?? c.tint ?? c.body,
				w: (ring.w ?? 0.8) * 0.45,
			});
		}
		layers.push({ depth: place([form.length * 0.55, 0]).depth, shapes });
	}
	return layers;
}

function stamenLayer(s: Stamens, view: View, rng: Rng): Layer {
	const lines: Pt[][] = [];
	const tips: Pt[] = [];
	let depth = 0;
	for (let i = 0; i < s.count; i++) {
		const theta = ((i + rng.range(-0.3, 0.3)) / s.count) * Math.PI * 2;
		const lift = s.lift + rng.range(-0.25, 0.15);
		const l = s.length * rng.range(0.7, 1.05);
		const r0 = s.r0 ?? 0;
		const z0 = s.z0 ?? 0;
		const base = project(Math.cos(theta) * r0, Math.sin(theta) * r0, z0, view);
		const mid = project(
			Math.cos(theta) * (r0 + l * 0.5 * Math.cos(lift)),
			Math.sin(theta) * (r0 + l * 0.5 * Math.cos(lift)),
			z0 + l * 0.55 * Math.sin(lift),
			view,
		);
		const tip = project(
			Math.cos(theta) * (r0 + l * Math.cos(lift)),
			Math.sin(theta) * (r0 + l * Math.cos(lift)),
			z0 + l * Math.sin(lift),
			view,
		);
		// 花丝画成直线：小图上看不出弯，省下一半的字。
		lines.push([base.p, tip.p]);
		tips.push(tip.p);
		depth += mid.depth / s.count;
	}
	return {
		depth,
		shapes: [
			{ path: strokes(lines), role: 'vein', color: s.filament, w: s.w ?? s.dot * 0.3 },
			{ path: dots(tips), role: 'dot', color: s.anther, w: s.dot },
		],
	};
}

function diskLayer(d: Disk, view: View, rng: Rng): Layer {
	const z0 = d.z0 ?? 0;
	const ring: Pt[] = [];
	for (let i = 0; i < 10; i++) {
		const a = (i / 10) * Math.PI * 2;
		ring.push(project(Math.cos(a) * d.r, Math.sin(a) * d.r, z0, view).p);
	}
	const shapes: Shape[] = [
		{ path: blob(ring), role: 'body', color: d.color, ...(d.edge ? { edge: d.edge } : {}) },
	];
	if (d.dots) {
		const pts: Pt[] = [];
		for (let i = 0; i < d.dots.count; i++) {
			// 向日葵式的黄金角排布，点在盘面上分得匀。
			const a = i * 2.39996 + rng.range(-0.1, 0.1);
			const r = d.r * 0.82 * Math.sqrt((i + 0.5) / d.dots.count);
			pts.push(project(Math.cos(a) * r, Math.sin(a) * r, z0 + 0.01, view).p);
		}
		shapes.push({ path: dots(pts), role: 'dot', color: d.dots.color, w: d.dots.size });
	}
	return { depth: project(0, 0, z0, view).depth, shapes };
}

/** 拼出一朵花。 */
export function buildFlower(spec: FlowerSpec, view: View, rng: Rng): Built {
	const layers: Layer[] = [];
	for (const ring of spec.rings) layers.push(...ringLayers(ring, view, rng));
	if (spec.disk) layers.push(diskLayer(spec.disk, view, rng));
	if (spec.stamens) layers.push(stamenLayer(spec.stamens, view, rng));
	layers.sort((a, b) => a.depth - b.depth);
	const shapes = layers.flatMap((layer) => layer.shapes);
	return { shapes, r: radius(shapes) };
}
