/**
 * 九月 · 菊。草本，一根茎从画框下缘偏左处长出，顶上一朵大花，旁枝上一朵小些的花和一个花苞。
 * 花是许多窄长的瓣叠成几圈：外圈平展略反卷，越往里越立越内扣，里圈颜色加深。
 * 平瓣的是团团的一朵；管瓣（「丝」）的瓣细长，外圈垂下、瓣尖打钩。
 * 叶互生，羽状深裂成五片，叶背翻过来的用浅色。
 */

import type { Rng } from '../../seed.ts';
import { drawLimb, limb, walk, widths } from '../branch.ts';
import { pearl } from '../bud.ts';
import { buildFlower, type FlowerSpec, type Ring, strokes } from '../flower.ts';
import { angleOf, blob, dist, type Pt, sub } from '../geom.ts';
import { palmateShapes } from '../leaf.ts';
import { type Hue, hueKey } from '../paint.ts';
import type { View } from '../petal.ts';
import { type Def, makeDef, type Scene } from '../scene.ts';
import type { Ctx, Species, Variety } from '../species.ts';

interface Ju extends Variety {
	hue: Hue;
	/** 平瓣是团花，管瓣是细长下垂的丝瓣。 */
	form: 'flat' | 'tube';
}

const kinds: readonly (Ju & { weight: number })[] = [
	{ label: '金菊', hue: 'yellow', form: 'flat', weight: 0.3 },
	{ label: '白菊', hue: 'white', form: 'flat', weight: 0.18 },
	{ label: '紫菊', hue: 'purple', form: 'flat', weight: 0.14 },
	{ label: '红菊', hue: 'crimson', form: 'flat', weight: 0.12 },
	{ label: '金丝', hue: 'yellow', form: 'tube', weight: 0.14 },
	{ label: '白丝', hue: 'white', form: 'tube', weight: 0.12 },
];

/** 一朵菊。L 是外瓣的长；detail 1 是小枝与侧花，2 是题头的主花。单朵小图另见 bloom。 */
function flowerSpec(v: Ju, L: number, w: number, detail: 1 | 2): FlowerSpec {
	const tube = v.form === 'tube';
	const body = { body: v.hue, edge: hueKey(v.hue, 'edge') };
	const deep = {
		body: hueKey(v.hue, v.hue === 'white' ? 'base' : 'deep'),
		edge: hueKey(v.hue, 'edge'),
	};
	const ring = (
		n: number,
		k: number,
		lift: number,
		curl: number,
		z0: number,
		deeper = false,
	): Ring => ({
		n,
		form: {
			length: L * k,
			width: L * k * (tube ? 0.13 : 0.27),
			widest: tube ? 0.75 : 0.62,
			fullness: 0.7,
			base: 0.3,
			tip: 'round',
			points: 2,
		},
		lift,
		curl,
		cup: tube ? 0.5 : 0.3,
		r0: L * 0.05,
		z0: L * z0,
		phase: (n % 3) / 3,
		jitter: 0.6,
		colors: deeper ? deep : body,
		w,
	});
	const scale = detail === 2 ? 1 : 0.5;
	const n = (x: number) => Math.max(5, Math.round(x * scale));
	const rings = tube
		? [
				ring(n(20), 1.25, -0.55, -0.9, 0),
				ring(n(18), 1.05, -0.05, -0.5, 0.05),
				ring(n(14), 0.7, 0.7, 0.3, 0.12, true),
				ring(n(10), 0.45, 1.2, 0.6, 0.2, true),
			]
		: [
				ring(n(20), 1, -0.15, -0.25, 0),
				ring(n(18), 0.86, 0.35, 0, 0.06),
				ring(n(15), 0.68, 0.85, 0.3, 0.13, true),
				ring(n(11), 0.48, 1.25, 0.55, 0.2, true),
			];
	return { rings };
}

const flowerDef = (key: string, spec: FlowerSpec, view: View, rng: Rng): Def =>
	makeDef(key, buildFlower(spec, view, rng).shapes);

/** 叶：羽状五裂，S 是叶长。 */
function leafDef(key: string, S: number, back: boolean, w: number, rng: Rng): Def {
	const lobe = (angle: number, k: number, wk: number) => ({
		angle: angle + rng.range(-0.08, 0.08),
		length: S * k * rng.range(0.92, 1.05),
		width: S * wk,
	});
	return makeDef(
		key,
		palmateShapes(
			{
				lobes: [
					lobe(-1.05, 0.5, 0.26),
					lobe(-0.5, 0.78, 0.3),
					lobe(0, 1, 0.34),
					lobe(0.5, 0.78, 0.3),
					lobe(1.05, 0.5, 0.26),
				],
				sinus: 0.42,
				stalk: S * 0.28,
			},
			back ? { back: true, w } : { halfTint: true, w },
			rng,
		).shapes,
	);
}

const budDef = (v: Ju, r: number, w: number) =>
	makeDef(
		'b',
		pearl({
			r,
			body: v.hue,
			edge: hueKey(v.hue, 'edge'),
			tint: hueKey(v.hue, 'deep'),
			calyx: 'leaf',
			w,
			tall: 1.05,
			sepal: 0.9,
		}),
	);

/** 一根茎：从 base 长到 top，微弯。 */
function stem(
	scene: Scene,
	base: Pt,
	top: Pt,
	w0: number,
	step: number,
	rng: Rng,
	o: { entry?: { W: number; H: number }; w: number; arc?: number },
) {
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

/** 沿茎互生的叶，越往上越小；叶柄朝外斜，叶片略垂。 */
function leavesAlong(
	scene: Scene,
	l: ReturnType<typeof limb>,
	ts: number[],
	defs: { face: Def; back: Def },
	rng: Rng,
	side0: 1 | -1,
) {
	let side = side0;
	for (const t of ts) {
		const { p, dir } = l.at(t);
		const a = angleOf(dir) + side * rng.range(0.75, 1.1);
		const droop = a + (Math.PI / 2 - a) * 0.2;
		const back = rng.chance(0.22);
		scene.add({
			kind: 'leaf',
			step: l.step + t,
			origin: p,
			z: 1,
			uses: [
				{
					def: back ? defs.back : defs.face,
					at: p,
					rot: droop,
					scale: rng.range(0.85, 1.05) * (1 - 0.35 * t),
				},
			],
		});
		side = -side as 1 | -1;
	}
}

function spray(ctx: Ctx, v: Ju): Pt {
	const { scene, rng, W, H } = ctx;
	const k = Math.min(W, H) / 400;
	const tall = ctx.aspect === 'tall';
	const s = rng.chance(0.6) ? 1 : -1;
	const mx = (x: number) => (s > 0 ? x : 1 - x) * W;
	const anchor: Pt = [mx(rng.range(0.3, 0.4)), H];
	const F: Pt = [mx(rng.range(0.52, 0.62)), H * rng.range(tall ? 0.18 : 0.22, tall ? 0.26 : 0.32)];
	const main = stem(scene, anchor, F, 4 * k, 0, rng, {
		entry: { W, H },
		w: 1.2,
		arc: -s * rng.range(0.06, 0.12),
	});
	const defs = {
		face: leafDef('lf', 52 * k, false, 0.8, rng.fork('leaf')),
		back: leafDef('lb', 52 * k, true, 0.8, rng.fork('leaf-back')),
	};
	leavesAlong(scene, main, [0.26, 0.4, 0.54, 0.68, 0.82], defs, rng, -s as 1 | -1);

	// 旁枝：一朵侧看的小花，伸向花的外侧；另一根短的顶一个花苞。
	const t1 = rng.range(0.45, 0.58);
	const G: Pt = [mx(rng.range(0.76, 0.86)), H * rng.range(0.42, 0.54)];
	const side = stem(scene, main.at(t1).p, G, 2.6 * k, 1 + t1, rng, { w: 1 });
	leavesAlong(scene, side, [0.45], defs, rng, s);
	const small = flowerDef(
		'g',
		flowerSpec(v, 36 * k, 0.8, 1),
		{ tilt: rng.range(0.9, 1.1), turn: 0 },
		rng.fork('side'),
	);
	scene.add({
		kind: 'flower',
		step: 20,
		origin: G,
		z: 2,
		uses: [{ def: small, at: G, rot: s * rng.range(0.2, 0.45) }],
	});
	if (rng.chance(0.75)) {
		const t2 = rng.range(0.62, 0.74);
		const B: Pt = [mx(rng.range(0.3, 0.4)), H * rng.range(0.24, 0.34)];
		stem(scene, main.at(t2).p, B, 2 * k, 1 + t2, rng, { w: 1 });
		scene.add({
			kind: 'bud',
			step: 21,
			origin: B,
			z: 2,
			uses: [{ def: budDef(v, 11 * k, 0.8), at: B, rot: -s * rng.range(0.1, 0.3) }],
		});
	}
	const big = flowerDef(
		'f',
		flowerSpec(v, 60 * k, 0.8, 2),
		{ tilt: rng.range(0.5, 0.7), turn: 0 },
		rng.fork('flower'),
	);
	scene.add({
		kind: 'flower',
		step: 22,
		origin: F,
		z: 3,
		uses: [{ def: big, at: F, rot: s * rng.range(-0.1, 0.15) }],
	});
	return anchor;
}

function sprig(ctx: Ctx, v: Ju): Pt {
	const { scene, rng } = ctx;
	const anchor: Pt = [rng.range(42, 50), 120];
	const F: Pt = [rng.range(64, 72), rng.range(36, 42)];
	const main = stem(scene, anchor, F, 2.4, 0, rng, { entry: { W: 120, H: 120 }, w: 1.3 });
	const face = leafDef('lf', 22, false, 1, rng.fork('leaf'));
	leavesAlong(scene, main, [0.3, 0.58], { face, back: face }, rng, -1);
	const def = flowerDef('f', flowerSpec(v, 26, 1, 1), { tilt: 0.6, turn: 0 }, rng.fork('flower'));
	scene.add({ kind: 'flower', step: 10, origin: F, z: 3, uses: [{ def, at: F, rot: 0 }] });
	return anchor;
}

/**
 * 单朵小图：32 像素里看不出一瓣瓣的遮挡，改用两圈星形的轮廓（瓣尖与瓣间交替取点），
 * 外圈本色、里圈深色，再从花心向瓣尖拉几道瓣缝。
 */
function star(R: number, n: number, inner: number, phase: number, squash: number): Pt[] {
	const pts: Pt[] = [];
	for (let i = 0; i < n * 2; i++) {
		const a = ((i + phase) / (n * 2)) * Math.PI * 2;
		const r = i % 2 === 0 ? R : R * inner;
		pts.push([Math.cos(a) * r, Math.sin(a) * r * squash]);
	}
	return pts;
}

function bloom(ctx: Ctx, v: Ju): Pt {
	const tube = v.form === 'tube';
	const R = tube ? 14.5 : 13;
	const n = tube ? 14 : 11;
	const edge = hueKey(v.hue, 'edge');
	const outer = star(R, n, tube ? 0.3 : 0.62, 0, 0.9);
	const seams: Pt[][] = outer
		.filter((_, i) => i % 2 === 0)
		.map((p) => [
			[0, 0],
			[p[0] * 0.8, p[1] * 0.8],
		]);
	const def = makeDef('f', [
		{ path: blob(outer, tube ? 0.3 : 0.55), role: 'body', color: v.hue, edge, w: 0.9 },
		{ path: strokes(seams), role: 'vein', color: edge, w: 0.5 },
		{
			path: blob(star(R * 0.5, 7, 0.6, 0.5, 0.9), 0.55),
			role: 'body',
			color: hueKey(v.hue, v.hue === 'white' ? 'base' : 'deep'),
			edge,
			w: 0.9,
		},
	]);
	ctx.scene.add({
		kind: 'flower',
		step: 0,
		origin: [16, 16],
		z: 0,
		uses: [{ def, at: [16, 16], rot: ctx.rng.range(0, 0.5) }],
	});
	return [16, 16];
}

export const ju: Species<Ju> = {
	variety(rng) {
		let x = rng();
		for (const kind of kinds) {
			x -= kind.weight;
			if (x < 0) return { label: kind.label, hue: kind.hue, form: kind.form };
		}
		return { label: '金菊', hue: 'yellow', form: 'flat' };
	},
	spray,
	sprig,
	bloom,
};
