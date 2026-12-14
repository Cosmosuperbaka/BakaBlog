/**
 * 十月 · 芙蓉（木芙蓉）。木本，枝粗而疏，花大而稀：五片宽瓣叠成浅盘，瓣上放射着脉，
 * 花心立一根蕊柱；醉芙蓉一枝上白花与粉花同开，是一日之内由白转粉的写照。
 * 叶大，掌状五裂，叶柄长；花苞圆，托着几片细长的苞片。
 */

import type { Rng } from '../../seed.ts';
import { alongSites, type Blooms, blossom, type Site } from '../blossom.ts';
import {
	drawLimb,
	type Limb,
	limb,
	moss,
	mossShape,
	sideAngle,
	sprout,
	walk,
	widths,
} from '../branch.ts';
import { pearl } from '../bud.ts';
import { buildFlower, dots, type FlowerSpec, strokes } from '../flower.ts';
import { angleOf, blob, deg, dist, type Pt, sub, taper } from '../geom.ts';
import type { ColorKey } from '../paint.ts';
import type { View } from '../petal.ts';
import { type Def, makeDef, type Shape } from '../scene.ts';
import type { Ctx, Species, Variety } from '../species.ts';

/** 一个品种：花的本色、分染、勾线；醉芙蓉的侧转花是已经转红的那一批。 */
interface Fu extends Variety {
	body: ColorKey;
	tint: ColorKey;
	edge: ColorKey;
	/** 侧转的花、花苞的本色。醉芙蓉在这里与正面花不同。 */
	later: ColorKey;
	double: boolean;
}

const kinds: readonly (Omit<Fu, 'double'> & { weight: number; double: number })[] = [
	{
		label: '粉芙蓉',
		body: 'pink',
		tint: 'pink-deep',
		edge: 'pink-edge',
		later: 'pink',
		weight: 0.3,
		double: 0.15,
	},
	{
		label: '红芙蓉',
		body: 'pink-deep',
		tint: 'crimson',
		edge: 'crimson-edge',
		later: 'pink-deep',
		weight: 0.2,
		double: 0.3,
	},
	{
		label: '白芙蓉',
		body: 'white',
		tint: 'pink',
		edge: 'white-edge',
		later: 'white',
		weight: 0.16,
		double: 0.1,
	},
	{
		label: '醉芙蓉',
		body: 'white',
		tint: 'pink-deep',
		edge: 'pink-edge',
		later: 'pink-deep',
		weight: 0.34,
		double: 0.3,
	},
];

/** 一朵花的色：正面（初开）或转红的。 */
const tone = (v: Fu, later: boolean) => (later ? v.later : v.body);

/**
 * 一朵芙蓉：背后五片小萼，五片宽圆的大瓣，瓣根染深，脉放射；重瓣的里面再叠两圈渐小的。
 * size 是瓣长，w 是勾线宽；level 0 小枝与侧花，1 带瓣脉，2 题头的大花。
 */
function flowerSpec(
	v: Fu,
	later: boolean,
	size: number,
	w: number,
	stamens: number,
	level: 0 | 1 | 2,
	calyx: boolean,
	lite = false,
): FlowerSpec {
	const body = tone(v, later);
	const edge = body === 'white' ? 'white-edge' : v.edge;
	const tint = body === 'white' ? 'pink' : v.tint;
	const wide = level === 0 || lite ? ('round' as const) : ('ruffle' as const);
	const rings: FlowerSpec['rings'] = [];
	if (calyx)
		rings.push({
			n: 5,
			form: {
				length: size * 0.42,
				width: size * 0.34,
				widest: 0.4,
				fullness: 0.6,
				base: 0.3,
				tip: 'point',
				points: 2,
			},
			lift: -0.1,
			r0: size * 0.04,
			z0: -size * 0.1,
			jitter: 0.3,
			colors: { body: 'calyx-green', edge: 'leaf-edge' },
			w,
		});
	rings.push({
		n: 5,
		form: {
			length: size,
			width: size * 1.18,
			widest: 0.72,
			fullness: 0.4,
			base: 0.22,
			tip: wide,
			teeth: 0.03,
			points: level === 2 ? 6 : 3,
		},
		lift: 0.22,
		curl: -0.15,
		cup: 0.32,
		r0: size * 0.05,
		jitter: 0.35,
		colors: { body, edge, tint, vein: v.edge },
		...(lite ? {} : { tint: { region: 'root' as const, amount: 0.32, opacity: 0.8 } }),
		...(level > 0 ? { veins: level === 2 ? 5 : 3 } : {}),
		w,
	});
	if (v.double && level === 2) {
		for (const [k, lift] of [
			[0.78, 0.5],
			[0.54, 0.8],
		] as const)
			rings.push({
				n: 5,
				form: {
					length: size * k,
					width: size * k * 1.15,
					widest: 0.7,
					fullness: 0.42,
					base: 0.22,
					tip: 'ruffle',
					teeth: 0.04,
					points: 4,
				},
				lift,
				cup: 0.4,
				r0: size * 0.04,
				phase: 0.5,
				jitter: 0.4,
				colors: { body: body === 'white' ? 'white' : body, edge, tint },
				w,
			});
	}
	return {
		rings,
		stamens: {
			count: stamens,
			length: size * 0.4,
			lift: 1.25,
			r0: size * 0.03,
			z0: size * 0.1,
			filament: 'filament',
			anther: 'gold',
			dot: Math.max(1.1, size * 0.06),
			w: Math.max(0.4, size * 0.022),
		},
		disk: { r: size * (lite ? 0.2 : 0.07), z0: size * 0.04, color: tint },
	};
}

function def(key: string, spec: FlowerSpec, view: View, rng: Rng): Def {
	const built = buildFlower(spec, view, rng);
	return { key, shapes: built.shapes, r: built.r };
}

/** 花苞：圆润的瓣团，底下是萼，两侧各一片细长的苞片斜斜伸出。 */
function budShapes(v: Fu, r: number, w: number, later: boolean): Shape[] {
	const body = tone(v, later);
	const shapes = pearl({
		r,
		body,
		edge: body === 'white' ? 'white-edge' : v.edge,
		tint: body === 'white' ? 'pink' : v.tint,
		calyx: 'calyx-green',
		w,
		tall: 1.15,
		sepal: 0.9,
	});
	for (const side of [-1, 1]) {
		shapes.push({
			path: blob([
				[side * r * 0.1, r * 0.15],
				[side * r * 0.85, -r * 0.5],
				[side * r * 1.05, -r * 1.55],
				[side * r * 0.45, -r * 0.65],
			]),
			role: 'body',
			color: 'calyx-green',
			edge: 'leaf-edge',
			w: w * 0.8,
		});
	}
	return shapes;
}

/** 一套花：正面花、侧转花、两种苞。lite 给小枝用，少一圈瓣与花丝。 */
function blooms(v: Fu, size: number, w: number, stamens: number, rng: Rng, lite = false): Blooms {
	const front = def(
		'f0',
		flowerSpec(v, false, size * 1.25, w, stamens, lite ? 1 : 2, false, lite),
		{ tilt: 0.2, turn: 0 },
		rng,
	);
	const side = def(
		'f1',
		flowerSpec(v, true, size * 1.05, w, lite ? 0 : stamens / 2, lite ? 0 : 1, true),
		{ tilt: 0.85, turn: 0 },
		rng,
	);
	const bud = (key: string, later: boolean, r: number): Def => ({
		key,
		shapes: budShapes(v, r, w, later),
		r: r * 1.6,
	});
	return {
		front,
		turned: [side],
		buds: [bud('b0', false, size * 0.5), bud('b1', true, size * 0.42)],
	};
}

/**
 * 掌状五裂的大叶：心形的基部，五个宽三角形的裂片，中裂最长、两边递短，缺口浅；叶柄细长。
 * 叶片的基部在原点、叶轴沿 +x，叶柄向后伸出去。S 是中裂的长。
 */
function leafDefs(S: number, w: number, rng: Rng, turned: boolean): { face: Def; back: Def } {
	// 小图里的叶只留三条脉。
	const fine = turned;
	const tips = [-1.12, -0.56, 0, 0.56, 1.12];
	const reach = [0.7, 0.92, 1, 0.92, 0.7].map((k) => k * S);
	const at = (phi: number, r: number): Pt => [Math.cos(phi) * r, Math.sin(phi) * r];
	const outline = (): Pt[] => {
		const pts: Pt[] = [at(-Math.PI, S * 0.12), at(-2.55, S * 0.38), at(-1.95, S * 0.6)];
		tips.forEach((phi, i) => {
			const R = (reach[i] as number) * rng.range(0.95, 1.05);
			pts.push(at(phi - 0.26, R * 0.9), at(phi, R), at(phi + 0.26, R * 0.9));
			const next = tips[i + 1];
			if (next !== undefined)
				pts.push(at((phi + next) / 2, Math.min(R, reach[i + 1] as number) * 0.74));
		});
		pts.push(at(1.95, S * 0.6), at(2.55, S * 0.38));
		return pts;
	};
	const stalk = taper(
		[
			[-S * 0.45, 0],
			[S * 0.04, 0],
		],
		[S * 0.05, S * 0.035],
		{ tip: 0.5 },
	);
	const veins = (color: ColorKey, k: number): Shape => ({
		path: strokes(
			tips.flatMap((phi, i) =>
				fine || i % 2 === 1 || i === 2
					? [[[0, 0], at(phi, (reach[i] as number) * 0.88)] as Pt[]]
					: [],
			),
		),
		role: 'vein',
		color,
		w: w * k,
	});
	const build = (back: boolean): Shape[] => {
		const shapes: Shape[] = [
			{ path: stalk, role: 'body', color: 'leaf-deep' },
			{
				path: blob(outline(), 0.55),
				role: 'body',
				color: back ? 'leaf-back' : 'leaf',
				edge: 'leaf-edge',
				w,
			},
		];
		if (!back)
			// 阴阳叶：只把叶的下半染深，整片一块。
			shapes.push({
				path: blob(
					[
						[0, 0],
						[S * 0.82, S * 0.04],
						[S * 0.66, S * 0.3],
						[S * 0.4, S * 0.46],
						[S * 0.1, S * 0.3],
					],
					0.7,
				),
				role: 'tint',
				color: 'leaf-deep',
				opacity: 0.55,
			});
		shapes.push(veins(back ? 'leaf-deep' : 'vein', 0.6));
		// 叶面的柔毛：疏疏落落几点，只在大图里点。
		if (fine) {
			const hairs: Pt[] = [];
			for (let i = 0; i < 16; i++) {
				const phi = rng.range(-1.2, 1.2);
				hairs.push(at(phi, S * rng.range(0.25, 0.8) * (1 - Math.abs(phi) * 0.18)));
			}
			shapes.push({
				path: dots(hairs),
				role: 'dot',
				color: back ? 'leaf-deep' : 'vein',
				w: Math.max(0.9, S * 0.016),
			});
		}
		return shapes;
	};
	const face = makeDef('lf', build(false));
	return { face, back: turned ? makeDef('lb', build(true)) : face };
}

/**
 * 沿枝放叶：叶柄长，叶片离枝一段，朝枝的两侧交替斜出、略垂；花让开，免得盖住花心。
 * 叶片中心要避开已有的花，避不开的跳过。
 */
function leaves(
	scene: Ctx['scene'],
	limbs: readonly Limb[],
	taken: readonly { p: Pt; r: number }[],
	S: number,
	gap: number,
	w: number,
	rng: Rng,
	turned = true,
	limit = 99,
): void {
	const defs = leafDefs(S, w, rng, turned);
	const stalk = S * 0.45;
	const placed: Pt[] = [];
	const blocked = (p: Pt, a: number) => {
		const c: Pt = [p[0] + Math.cos(a) * (stalk + S * 0.5), p[1] + Math.sin(a) * (stalk + S * 0.5)];
		return (
			taken.some((q) => dist(c, q.p) < q.r * 0.7 + S * 0.3) ||
			placed.some((q) => dist(c, q) < S * 1.15)
		);
	};
	const put = (l: Limb, t: number, a0: number) => {
		const { p } = l.at(t);
		// 正对着花就换个角度，几个角度都不行再放弃。
		const a = [0, 0.5, -0.5, 0.95, -0.95].map((d) => a0 + d).find((x) => !blocked(p, x));
		if (a === undefined || placed.length >= limit) return false;
		placed.push([p[0] + Math.cos(a) * (stalk + S * 0.5), p[1] + Math.sin(a) * (stalk + S * 0.5)]);
		const base: Pt = [p[0] + Math.cos(a) * stalk, p[1] + Math.sin(a) * stalk];
		const mirror = rng.chance(0.5);
		scene.add({
			kind: 'leaf',
			step: l.step + t,
			origin: p,
			z: 1,
			uses: [
				{
					def: turned && rng.chance(0.25) ? defs.back : defs.face,
					at: base,
					// 叶带着长柄，镜像时轴向会掉头，所以镜像的同时转半圈，叶柄仍然接在枝上。
					...(mirror ? { rot: a + Math.PI, flip: true } : { rot: a }),
					scale: rng.range(0.85, 1.08),
				},
			],
		});
		return true;
	};
	for (const [i, l] of limbs.entries()) {
		let side: 1 | -1 = rng.sign();
		for (
			let t = i === 0 ? rng.range(0.5, 0.65) : rng.range(0.2, 0.4);
			t < 0.9;
			t += (gap / 100) * rng.range(0.8, 1.25)
		) {
			side = -side as 1 | -1;
			const { dir } = l.at(t);
			let a = angleOf(dir) + side * rng.range(0.9, 1.35);
			if (Math.sin(a) < -0.3) a += side * 0.3;
			put(l, t, a);
		}
		if (i > 0 && rng.chance(0.7)) put(l, 1, angleOf(l.at(1).dir) + rng.range(-0.4, 0.4));
	}
}

/** 各比例下入画点的高度与老干梢头的落点（按画框的比例）。 */
const frame = {
	wide: {
		y: [0.64, 0.82],
		to: [
			[0.66, 0.8],
			[0.28, 0.44],
		],
	},
	square: {
		y: [0.68, 0.86],
		to: [
			[0.62, 0.78],
			[0.26, 0.42],
		],
	},
	tall: {
		y: [0.78, 0.92],
		to: [
			[0.55, 0.72],
			[0.2, 0.34],
		],
	},
} as const;

function spray(ctx: Ctx, v: Fu): Pt {
	const { scene, rng, W, H } = ctx;
	const m = Math.min(W, H);
	const f = frame[ctx.aspect];
	const anchor: Pt = [0, H * rng.range(f.y[0], f.y[1])];
	const target: Pt = [W * rng.range(f.to[0][0], f.to[0][1]), H * rng.range(f.to[1][0], f.to[1][1])];
	const a0 = angleOf(sub(target, anchor)) + rng.range(-0.1, 0.1);
	const length = dist(anchor, target);
	const w0 = m * rng.range(0.04, 0.05);
	const k = m / 400;

	// 主枝：粗壮，微微曲折。
	const trunkPts = walk(
		anchor,
		a0,
		length,
		{
			segs: 4,
			wobble: 0.1,
			kink: { chance: 0.35, angle: deg(14) },
			pull: { angle: a0, k: 0.3, target },
			arc: rng.range(-0.06, 0.06),
		},
		rng,
	);
	const trunk = limb(trunkPts, widths(trunkPts, w0, 2 * k, 0.1), 0);
	const limbs: Limb[] = [trunk];
	const forks = rng.int(2, 3);
	for (let i = 0; i < forks; i++) {
		const t = rng.range(0.22, 0.7);
		const side = i % 2 === 0 ? -1 : 1;
		const a = sideAngle(trunk, t, side, deg(rng.range(26, 44)));
		const pts = walk(
			sprout(trunk, t),
			a,
			length * rng.range(0.34, 0.5),
			{
				segs: 3,
				wobble: 0.08,
				kink: { chance: 0.3, angle: deg(10) },
				pull: { angle: a, k: 0.2 },
				arc: side < 0 ? 0.1 : -0.1,
			},
			rng,
		);
		const child = limb(
			pts,
			widths(pts, Math.max(trunk.at(t).w * 0.6, 3.6 * k), 2 * k, 0.08),
			1 + t,
		);
		limbs.push(child);
		if (rng.chance(0.65)) {
			const t2 = rng.range(0.4, 0.75);
			const a2 = sideAngle(child, t2, i % 2 === 0 ? 1 : -1, deg(rng.range(30, 50)));
			const pts2 = walk(
				sprout(child, t2),
				a2,
				length * rng.range(0.14, 0.24),
				{ segs: 2, wobble: 0.09, arc: rng.range(-0.15, 0.15) },
				rng,
			);
			limbs.push(
				limb(pts2, widths(pts2, Math.max(child.at(t2).w * 0.6, 2.6 * k), 1.5 * k), 2 + t2),
			);
		}
	}

	const sites: Site[] = [];
	const r = 46 * k;
	for (const l of limbs) {
		sites.push(...alongSites(l, 70 * k, l === trunk ? 0.62 : 0.3, r, rng));
	}
	const mossSize = Math.max(1.3, w0 * 0.05);
	limbs.forEach((l, i) => {
		drawLimb(scene, l, {
			color: 'bark',
			tension: 0.8,
			flatStart: i === 0,
			extra: i === 0 ? [mossShape(moss(trunk, rng.int(4, 6), mossSize, rng), mossSize)] : [],
			w: 1.6,
			entry: { W, H },
		});
	});
	const b = blooms(v, 44 * k, 0.8, 12, rng.fork('blooms'));
	const focus: Pt = [W * rng.range(0.4, 0.56), H * rng.range(0.3, 0.46)];
	const taken = blossom(
		scene,
		sites,
		b,
		{
			focus,
			open: rng.int(3, 5),
			buds: rng.int(1, 2),
			r,
			anchor,
			overlap: 0.8,
			frontShare: 0.3,
			tipBuds: true,
		},
		rng,
	);
	leaves(scene, limbs, taken, 80 * k, 70 * k, 0.8, rng.fork('leaves'), true, 7);
	return anchor;
}

function sprig(ctx: Ctx, v: Fu): Pt {
	const { scene, rng } = ctx;
	const anchor: Pt = [0, 120 * rng.range(0.7, 0.8)];
	const a0 = deg(rng.range(-40, -26));
	const pts = walk(
		anchor,
		a0,
		92,
		{
			segs: 3,
			wobble: 0.06,
			kink: { chance: 0.3, angle: deg(10) },
			pull: { angle: a0, k: 0.4 },
			arc: -0.05,
		},
		rng,
	);
	const main = limb(pts, widths(pts, 5, 1.6, 0.08), 0);
	drawLimb(scene, main, {
		color: 'bark',
		tension: 0.8,
		flatStart: true,
		w: 1.5,
		entry: { W: 120, H: 120 },
		extra: [mossShape(moss(main, 3, 1.3, rng), 1.3)],
	});
	const b = blooms(v, 20, 0.9, 6, rng.fork('blooms'), true);
	const sites: Site[] = alongSites(main, 36, 0.45, 19, rng);
	const taken = blossom(
		scene,
		sites,
		b,
		{
			focus: [rng.range(54, 72), rng.range(36, 54)],
			open: rng.int(1, 2),
			buds: rng.int(0, 1),
			r: 19,
			anchor,
			overlap: 0.8,
			frontShare: 0.7,
			tipBuds: true,
		},
		rng,
	);
	leaves(scene, [main], taken, 26, 40, 0.95, rng.fork('leaves'), false);
	return anchor;
}

/** 单朵：五片宽圆的瓣围着深色的花心，伸出一簇长花丝；线相对粗，瓣数不能多。 */
function bloom(ctx: Ctx, v: Fu): Pt {
	const size = 12.8;
	const spec: FlowerSpec = {
		rings: [
			{
				n: 5,
				form: {
					length: size,
					width: size * 1.1,
					widest: 0.7,
					fullness: 0.42,
					base: 0.25,
					tip: 'round',
					points: 2,
				},
				lift: 0.12,
				r0: size * 0.08,
				jitter: 0.3,
				colors: { body: v.body, edge: v.body === 'white' ? 'white-edge' : v.edge },
				w: 1,
			},
		],
		stamens: {
			count: 3,
			length: size * 0.5,
			lift: 1.1,
			z0: size * 0.3,
			filament: 'filament',
			anther: 'gold',
			dot: 1.8,
			w: 0.5,
		},
		disk: { r: size * 0.26, z0: size * 0.2, color: v.tint },
	};
	const built = buildFlower(spec, { tilt: 0.12, turn: 0 }, ctx.rng);
	ctx.scene.add({
		kind: 'flower',
		step: 0,
		origin: [16, 16],
		z: 0,
		uses: [
			{
				def: { key: 'f', shapes: built.shapes, r: built.r },
				at: [16, 16],
				rot: ctx.rng.range(-0.6, 0.6),
			},
		],
	});
	return [16, 16];
}

export const furong: Species<Fu> = {
	variety(rng) {
		let x = rng();
		let kind = kinds[0];
		for (const k of kinds) {
			x -= k.weight;
			if (x < 0) {
				kind = k;
				break;
			}
		}
		const picked = kind ?? (kinds[0] as (typeof kinds)[number]);
		const double = rng.chance(picked.double);
		return {
			label: double ? `重瓣${picked.label}` : picked.label,
			body: picked.body,
			tint: picked.tint,
			edge: picked.edge,
			later: picked.later,
			double,
		};
	},
	spray,
	sprig,
	bloom,
};
