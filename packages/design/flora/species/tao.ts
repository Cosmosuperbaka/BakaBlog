/**
 * 三月 · 桃。与梅、杏同属一路，区别在四处：枝软而斜出，细长的新条带着弧；
 * 花色粉到深粉，五瓣带尖，花心一点深红、花丝成簇；花与叶同时出，叶是细长的披针形、缘有细齿；
 * 碧桃的重瓣多一圈短瓣。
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
import { buildFlower, type FlowerSpec } from '../flower.ts';
import { angleOf, deg, dist, type Pt, sub } from '../geom.ts';
import { leafShapes } from '../leaf.ts';
import type { ColorKey } from '../paint.ts';
import type { View } from '../petal.ts';
import { type Def, makeDef } from '../scene.ts';
import type { Ctx, Species, Variety } from '../species.ts';

/** 一个品种：花色（本色、分染）、花苞色，以及是不是重瓣。 */
interface Tao extends Variety {
	body: ColorKey;
	tint: ColorKey;
	edge: ColorKey;
	bud: [ColorKey, ColorKey];
	double: boolean;
}

const kinds: readonly (Omit<Tao, 'double'> & { weight: number; double: number })[] = [
	{
		label: '桃花',
		body: 'pink',
		tint: 'pink-deep',
		edge: 'pink-edge',
		bud: ['pink-deep', 'crimson'],
		weight: 0.42,
		double: 0.15,
	},
	{
		label: '绛桃',
		body: 'pink-deep',
		tint: 'crimson',
		edge: 'crimson-edge',
		bud: ['crimson', 'crimson-deep'],
		weight: 0.3,
		double: 0.3,
	},
	{
		label: '白桃',
		body: 'white',
		tint: 'pink',
		edge: 'pink-edge',
		bud: ['pink', 'pink-deep'],
		weight: 0.28,
		double: 0.1,
	},
];

/**
 * 一朵桃花：外圈是贴着瓣根的小萼，五片带尖的瓣，瓣根分染到花心，花心一点深红，
 * 花丝成簇。重瓣的在里面再加一圈短瓣。size 是瓣长，w 是勾线宽。
 */
function flowerSpec(
	v: Tao,
	size: number,
	w: number,
	stamens: number,
	level: 0 | 1 | 2,
): FlowerSpec {
	const rings: FlowerSpec['rings'] = [
		{
			n: 5,
			form: {
				length: size * 0.5,
				width: size * 0.4,
				widest: 0.5,
				fullness: 0.6,
				base: 0.3,
				tip: 'point',
				points: 2,
			},
			lift: -0.5,
			r0: size * 0.08,
			phase: 0.5,
			jitter: 0.25,
			colors: { body: 'calyx' },
			w,
		},
		{
			n: 5,
			form: {
				length: size,
				width: size * 0.92,
				widest: 0.6,
				fullness: 0.62,
				base: 0.3,
				tip: 'point',
				points: 2,
			},
			lift: 0.16,
			cup: 0.3,
			r0: size * 0.12,
			jitter: 0.4,
			colors: { body: v.body, edge: v.edge, tint: v.tint },
			...(level > 0
				? {
						tint: {
							region: 'root' as const,
							amount: v.body === 'white' ? 0.62 : 0.42,
							opacity: 0.85,
						},
					}
				: {}),
			w,
		},
	];
	if (v.double && level === 2) {
		rings.push({
			n: 5,
			form: {
				length: size * 0.66,
				width: size * 0.68,
				widest: 0.6,
				fullness: 0.5,
				base: 0.3,
				tip: 'point',
				points: 2,
			},
			lift: 0.5,
			cup: 0.4,
			r0: size * 0.08,
			phase: 0.5,
			jitter: 0.4,
			colors: { body: v.body === 'white' ? 'pink' : v.body, edge: v.edge },
			w,
		});
	}
	return {
		rings,
		stamens: {
			count: stamens,
			length: size * 0.46,
			lift: 0.85,
			r0: size * 0.06,
			filament: v.body === 'white' ? 'pink-deep' : 'crimson',
			anther: 'gold',
			dot: Math.max(1, size * 0.07),
			w: Math.max(0.3, size * 0.024),
		},
		disk: { r: size * 0.1, z0: 0, color: 'crimson-deep' },
	};
}

function def(key: string, spec: FlowerSpec, view: View, rng: Rng): Def {
	const built = buildFlower(spec, view, rng);
	return { key, shapes: built.shapes, r: built.r };
}

/** 一套花：正面花、侧转花、两种苞。lite 给小枝用，只留一朵侧花与圆苞，正面花也少一圈。 */
function blooms(v: Tao, size: number, w: number, stamens: number, rng: Rng, lite = false): Blooms {
	const front = def(
		'f0',
		flowerSpec(v, size * 1.08, w, stamens, lite ? 0 : 2),
		{ tilt: 0.16, turn: 0 },
		rng,
	);
	const [bBody, bTint] = v.bud;
	const round: Def = {
		key: 'b0',
		shapes: pearl({
			r: size * 0.4,
			body: bBody,
			edge: 'crimson-edge',
			tint: bTint,
			calyx: 'calyx',
			w,
			tall: 1.2,
		}),
		r: size * 0.9,
	};
	if (lite)
		return {
			front,
			turned: [def('f1', flowerSpec(v, size, w, 0, 0), { tilt: 0.9, turn: 0 }, rng)],
			buds: [round],
		};
	return {
		front,
		turned: [def('f1', flowerSpec(v, size, w, stamens / 2, 0), { tilt: 0.8, turn: 0 }, rng)],
		buds: [round],
	};
}

/** 披针形的叶：细长、渐尖、缘有细齿，中脉微弯。三种姿态（正、背、卷边）共用一个轮廓。 */
function leafDefs(size: number, w: number, rng: Rng, turned: boolean): { face: Def; back: Def } {
	const form = {
		length: size,
		width: size * 0.26,
		widest: 0.42,
		fullness: 0.8,
		acumen: 0.3,
		serrate: { count: 9, depth: 0.06 },
		stalk: size * 0.09,
		bend: 0.5,
	};
	const r = rng.fork('leaf');
	const face = makeDef('lf', leafShapes(form, { halfTint: true, w }, r).shapes);
	// 小图里不画叶背，少一个定义。
	return {
		face,
		back: turned ? makeDef('lb', leafShapes(form, { back: true, w }, r).shapes) : face,
	};
}

/**
 * 沿枝放叶：叶斜着从枝上长出，稍向下垂，两侧交替；枝梢多半再顶一片。
 * 花叶同出，所以叶要多，但让开花的位置，免得盖住花心。
 */
function leaves(
	scene: Ctx['scene'],
	limbs: readonly Limb[],
	taken: readonly { p: Pt; r: number }[],
	size: number,
	gap: number,
	w: number,
	rng: Rng,
	turned = true,
): void {
	const defs = leafDefs(size, w, rng, turned);
	for (const [i, l] of limbs.entries()) {
		let side: 1 | -1 = rng.sign();
		// 主枝的下半截光着，叶从中段才开始。
		for (
			let t = i === 0 ? rng.range(0.55, 0.7) : rng.range(0.12, 0.3);
			t < 0.96;
			t += (gap / 100) * rng.range(0.8, 1.25)
		) {
			const { p, dir } = l.at(t);
			if (taken.some((q) => dist(p, q.p) < q.r * 0.7)) continue;
			side = -side as 1 | -1;
			// 叶斜出：与枝向夹 35 到 65 度，再往下垂一点。
			let a = angleOf(dir) + side * rng.range(0.6, 1.1);
			if (Math.sin(a) < -0.2) a += side * 0.25;
			scene.add({
				kind: 'leaf',
				step: l.step + t,
				origin: p,
				z: 1,
				uses: [
					{
						def: turned && rng.chance(0.28) ? defs.back : defs.face,
						at: p,
						rot: a,
						scale: rng.range(0.82, 1.08),
						flip: rng.chance(0.5),
					},
				],
			});
		}
		// 枝梢上的顶叶：顺着枝向，略偏。
		if (i > 0 && rng.chance(0.8)) {
			const { p, dir } = l.at(1);
			scene.add({
				kind: 'leaf',
				step: l.step + 1,
				origin: p,
				z: 1,
				uses: [
					{
						def: defs.face,
						at: p,
						rot: angleOf(dir) + rng.range(-0.35, 0.35),
						scale: rng.range(0.78, 0.98),
						flip: rng.chance(0.5),
					},
				],
			});
		}
	}
}

/** 各比例下入画点的高度与老干梢头的落点（按画框的比例）。 */
const frame = {
	wide: {
		y: [0.62, 0.8],
		to: [
			[0.74, 0.88],
			[0.22, 0.4],
		],
	},
	square: {
		y: [0.66, 0.84],
		to: [
			[0.7, 0.86],
			[0.2, 0.38],
		],
	},
	tall: {
		y: [0.78, 0.92],
		to: [
			[0.62, 0.8],
			[0.16, 0.32],
		],
	},
} as const;

function spray(ctx: Ctx, v: Tao): Pt {
	const { scene, rng, W, H } = ctx;
	const m = Math.min(W, H);
	const f = frame[ctx.aspect];
	const anchor: Pt = [0, H * rng.range(f.y[0], f.y[1])];
	const target: Pt = [W * rng.range(f.to[0][0], f.to[0][1]), H * rng.range(f.to[1][0], f.to[1][1])];
	const a0 = angleOf(sub(target, anchor)) + rng.range(-0.1, 0.1);
	const length = dist(anchor, target) * 1.0;
	const w0 = m * rng.range(0.032, 0.042);
	const k = m / 400;

	// 主枝：细而软，缓缓上扬，只有轻微的弯。
	const trunkPts = walk(
		anchor,
		a0,
		length,
		{
			segs: 4,
			wobble: 0.08,
			kink: { chance: 0.25, angle: deg(10) },
			pull: { angle: a0, k: 0.35, target },
			arc: rng.range(-0.05, 0.05),
		},
		rng,
	);
	const trunk = limb(trunkPts, widths(trunkPts, w0, 1.1 * k, 0.08), 0);
	const limbs: Limb[] = [trunk];

	// 斜出的分枝：细长而带弧，每根上再出一两根细梢。
	const forks = rng.int(3, 4);
	for (let i = 0; i < forks; i++) {
		const t = rng.range(0.14, 0.64);
		const side = i % 2 === 0 ? -1 : 1;
		const a = sideAngle(trunk, t, side, deg(rng.range(22, 38)));
		const pts = walk(
			sprout(trunk, t),
			a,
			length * rng.range(0.4, 0.58),
			{
				segs: 3,
				wobble: 0.07,
				kink: { chance: 0.2, angle: deg(8) },
				pull: { angle: a, k: 0.25 },
				arc: side < 0 ? 0.13 : -0.13,
			},
			rng,
		);
		const child = limb(
			pts,
			widths(pts, Math.max(trunk.at(t).w * 0.5, 2.4 * k), 1 * k, 0.06),
			1 + t,
		);
		limbs.push(child);
		const twigs = rng.int(1, 2) - (i % 2);
		for (let j = 0; j < twigs; j++) {
			const t2 = rng.range(0.3, 0.8);
			const a2 = sideAngle(child, t2, j % 2 === 0 ? 1 : -1, deg(rng.range(26, 48)));
			const pts2 = walk(
				sprout(child, t2),
				a2,
				length * rng.range(0.12, 0.22),
				{ segs: 2, wobble: 0.09, arc: rng.range(-0.15, 0.15) },
				rng,
			);
			limbs.push(
				limb(pts2, widths(pts2, Math.max(child.at(t2).w * 0.55, 1.5 * k), 0.8 * k), 2 + t2),
			);
		}
	}
	// 一根斜出的长新条：又细又直，是桃枝最显眼的特点。
	{
		const t = rng.range(0.38, 0.62);
		const a = deg(ctx.aspect === 'wide' ? rng.range(-50, -30) : rng.range(-80, -58));
		const reach = m * rng.range(0.28, 0.38);
		const pts = walk(sprout(trunk, t), a, reach, { segs: 3, wobble: 0.04, arc: 0.07 }, rng);
		limbs.push(
			limb(pts, widths(pts, Math.min(trunk.at(t).w * 0.34, 2.6 * k), 0.5 * k, 0), 1.5 + t),
		);
	}

	const sites: Site[] = [];
	const r = 21 * k;
	for (const l of limbs) {
		sites.push(...alongSites(l, 23 * k, l === trunk ? 0.6 : 0.2, r, rng));
	}
	const mossSize = Math.max(1.2, w0 * 0.05);
	limbs.forEach((l, i) => {
		drawLimb(scene, l, {
			color: 'bark',
			tension: 0.8,
			flatStart: i === 0,
			extra: i === 0 ? [mossShape(moss(trunk, rng.int(3, 5), mossSize, rng), mossSize)] : [],
			w: 1.6,
			entry: { W, H },
		});
	});
	const b = blooms(v, 20 * k, 0.8, 10, rng.fork('blooms'));
	const focus: Pt = [W * rng.range(0.38, 0.55), H * rng.range(0.3, 0.45)];
	const taken = blossom(
		scene,
		sites,
		b,
		{
			focus,
			open: rng.int(7, 9),
			buds: rng.int(4, 6),
			r,
			anchor,
			overlap: 0.66,
			frontShare: 0.3,
			tipBuds: true,
		},
		rng,
	);
	leaves(scene, limbs, taken, 54 * k, 38 * k, 0.8, rng.fork('leaves'));
	return anchor;
}

function sprig(ctx: Ctx, v: Tao): Pt {
	const { scene, rng } = ctx;
	const anchor: Pt = [0, 120 * rng.range(0.7, 0.8)];
	const a0 = deg(rng.range(-42, -28));
	const pts = walk(
		anchor,
		a0,
		100,
		{
			segs: 3,
			wobble: 0.06,
			kink: { chance: 0.3, angle: deg(10) },
			pull: { angle: a0, k: 0.4 },
			arc: -0.05,
		},
		rng,
	);
	const main = limb(pts, widths(pts, 4.4, 1, 0.08), 0);
	const t = rng.range(0.4, 0.6);
	const a = sideAngle(main, t, -1, deg(rng.range(30, 46)));
	const twigPts = walk(
		sprout(main, t),
		a,
		rng.range(28, 38),
		{ segs: 2, wobble: 0.08, arc: 0.12 },
		rng,
	);
	const twig = limb(twigPts, widths(twigPts, 2, 0.8), 1 + t);
	drawLimb(scene, main, {
		color: 'bark',
		tension: 0.8,
		flatStart: true,
		w: 1.5,
		entry: { W: 120, H: 120 },
		extra: [mossShape(moss(main, 3, 1.3, rng), 1.3)],
	});
	drawLimb(scene, twig, { color: 'bark', tension: 0.8, w: 1.3 });
	const b = blooms(v, 11, 0.9, 8, rng.fork('blooms'), true);
	const sites: Site[] = [
		...alongSites(main, 18, 0.35, 10.5, rng),
		...alongSites(twig, 16, 0.25, 10.5, rng),
	];
	const taken = blossom(
		scene,
		sites,
		b,
		{
			focus: [62, 50],
			open: 4,
			buds: 2,
			r: 10.5,
			anchor,
			overlap: 0.62,
			frontShare: 0.45,
			tipBuds: true,
		},
		rng,
	);
	leaves(scene, [main, twig], taken, 27, 20, 0.95, rng.fork('leaves'), false);
	return anchor;
}

/** 单朵：五片带尖的瓣围着深红的花心，几根花丝；线相对粗，瓣数不能多。 */
function bloom(ctx: Ctx, v: Tao): Pt {
	const size = 12.6;
	const spec: FlowerSpec = {
		rings: [
			{
				n: 5,
				form: {
					length: size,
					width: size * 0.96,
					widest: 0.6,
					fullness: 0.62,
					base: 0.32,
					tip: 'point',
					points: 2,
				},
				lift: 0.15,
				r0: size * 0.1,
				jitter: 0.3,
				colors: { body: v.body, edge: v.edge },
				w: 1,
			},
		],
		stamens: {
			count: 6,
			length: size * 0.46,
			lift: 0.9,
			z0: size * 0.3,
			filament: v.body === 'white' ? 'pink-deep' : 'crimson',
			anther: 'gold',
			dot: 1.6,
			w: 0.5,
		},
		disk: { r: size * 0.2, z0: size * 0.2, color: v.tint },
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

export const tao: Species<Tao> = {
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
			label: double ? `碧${picked.label}` : picked.label,
			body: picked.body,
			tint: picked.tint,
			edge: picked.edge,
			bud: picked.bud,
			double,
		};
	},
	spray,
	sprig,
	bloom,
};
