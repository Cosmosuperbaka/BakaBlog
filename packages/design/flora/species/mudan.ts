/**
 * 四月 · 牡丹。重瓣大花是画眼：外瓣宽而边缘碎裂、瓣尖外翻，越往里瓣越小越拢，瓣根分染深色，花心一团金蕊。
 * 叶是二回三出的复叶，小叶三裂；木质的老枝入画，花梗粗壮。一枝通常一朵大花，配一个花苞。
 */

import type { Rng } from '../../seed.ts';
import { drawLimb, limb, sprout, walk, widths } from '../branch.ts';
import { pearl } from '../bud.ts';
import { buildFlower, type FlowerSpec, type Ring } from '../flower.ts';
import { add, angleOf, dist, type Pt, polar, sub, taper } from '../geom.ts';
import { palmateShapes } from '../leaf.ts';
import { type Hue, hueKey } from '../paint.ts';
import type { View } from '../petal.ts';
import { type Def, makeDef, type Scene } from '../scene.ts';
import type { Ctx, Species, Variety } from '../species.ts';

interface Mudan extends Variety {
	hue: Hue;
}

const kinds: readonly (Mudan & { weight: number })[] = [
	{ label: '胭脂', hue: 'crimson', weight: 0.3 },
	{ label: '粉牡丹', hue: 'pink', weight: 0.3 },
	{ label: '玉版白', hue: 'white', weight: 0.15 },
	{ label: '魏紫', hue: 'purple', weight: 0.15 },
	{ label: '姚黄', hue: 'yellow', weight: 0.1 },
];

const colors = (hue: Hue) => ({
	body: hue,
	edge: hueKey(hue, 'edge'),
	tint: hueKey(hue, 'deep'),
});

/**
 * 一朵重瓣牡丹。L 是外瓣的长；detail 从 0（单朵小图）到 2（题头的大花），决定圈数、齿的细密与花脉。
 */
function flowerSpec(v: Mudan, L: number, w: number, detail: 0 | 1 | 2): FlowerSpec {
	const ring = (
		n: number,
		k: number,
		lift: number,
		curl: number,
		z0: number,
		points: number,
		extra: Partial<Ring> = {},
		tinted = true,
	): Ring => ({
		n,
		form: {
			length: L * k,
			width: L * k * 1.05,
			widest: 0.66,
			fullness: 0.45,
			base: 0.22,
			tip: points > 3 ? 'ruffle' : 'notch',
			teeth: 0.05,
			points,
		},
		lift,
		curl,
		cup: 0.4,
		r0: L * 0.08,
		z0: L * z0,
		jitter: 0.5,
		colors: colors(v.hue),
		...(detail > 0 && tinted
			? { tint: { region: 'root' as const, amount: 0.42, opacity: 0.7 } }
			: {}),
		w,
		...extra,
	});
	const rings: Ring[] =
		detail === 2
			? [
					ring(7, 1, 0.3, -0.3, 0, 9),
					ring(7, 0.82, 0.7, -0.15, 0.06, 8, { phase: 0.5 }),
					ring(6, 0.6, 1.05, 0.15, 0.14, 6, {}, false),
					ring(5, 0.38, 1.2, 0.5, 0.2, 3),
				]
			: detail === 1
				? [
						ring(6, 1, 0.35, -0.25, 0, 4),
						ring(5, 0.75, 0.8, 0, 0.08, 4, { phase: 0.5 }, false),
						ring(4, 0.5, 1.2, 0.35, 0.18, 3, {}, false),
					]
				: [ring(5, 1, 0.3, -0.2, 0, 2), ring(3, 0.66, 0.95, 0.1, 0.1, 2, { phase: 0.5 })];
	if (detail === 0) return { rings, disk: { r: L * 0.2, z0: L * 0.15, color: 'gold' } };
	return {
		rings,
		stamens: {
			count: detail === 1 ? 9 : 34,
			length: L * 0.22,
			lift: 0.75,
			r0: L * 0.06,
			z0: L * 0.3,
			filament: 'gold',
			anther: 'gold',
			dot: Math.max(1.4, L * 0.045),
			w: Math.max(0.4, L * 0.012),
		},
	};
}

/** 半开的花：只有里面几圈，外面托着绿萼。 */
function halfSpec(v: Mudan, L: number, w: number): FlowerSpec {
	return {
		rings: [
			{
				n: 4,
				form: {
					length: L * 0.55,
					width: L * 0.5,
					widest: 0.5,
					fullness: 0.7,
					base: 0.3,
					tip: 'point',
					points: 3,
				},
				lift: 0.1,
				curl: -0.5,
				r0: L * 0.05,
				colors: { body: 'leaf', edge: 'leaf-edge' },
				w,
			},
			{
				n: 5,
				form: {
					length: L * 0.7,
					width: L * 0.75,
					widest: 0.6,
					fullness: 0.5,
					base: 0.25,
					tip: 'ruffle',
					teeth: 0.06,
					points: 4,
				},
				lift: 1.05,
				curl: 0.25,
				cup: 0.4,
				r0: L * 0.06,
				z0: L * 0.05,
				jitter: 0.5,
				colors: colors(v.hue),
				tint: { region: 'root', amount: 0.55 },
				w,
			},
			{
				n: 4,
				form: {
					length: L * 0.5,
					width: L * 0.6,
					widest: 0.6,
					fullness: 0.5,
					base: 0.25,
					tip: 'notch',
					points: 3,
				},
				lift: 1.35,
				curl: 0.45,
				r0: L * 0.04,
				z0: L * 0.15,
				phase: 0.5,
				colors: colors(v.hue),
				tint: { region: 'root', amount: 0.55 },
				w,
			},
		],
	};
}

const flowerDef = (key: string, spec: FlowerSpec, view: View, rng: Rng): Def =>
	makeDef(key, buildFlower(spec, view, rng).shapes);

interface Leaves {
	terminal: Def;
	lateral: Def;
	back: Def;
}

/** 小叶：顶生的三裂，侧生的两裂；再备一片叶背。S 是小叶的长。 */
function leafDefs(S: number, w: number, rng: Rng, lite = false): Leaves {
	const tri = (r: Rng) => [
		{ angle: -0.6 + r.range(-0.1, 0.1), length: S * r.range(0.62, 0.75), width: S * 0.34 },
		{ angle: r.range(-0.08, 0.08), length: S, width: S * 0.4 },
		{ angle: 0.6 + r.range(-0.1, 0.1), length: S * r.range(0.62, 0.75), width: S * 0.34 },
	];
	const paint = { halfTint: !lite, w };
	const terminal = makeDef(
		'lt',
		palmateShapes({ lobes: tri(rng), sinus: 0.42 }, paint, rng).shapes,
	);
	const lateral = makeDef(
		'll',
		palmateShapes(
			{
				lobes: [
					{ angle: -0.42, length: S * 0.62, width: S * 0.34 },
					{ angle: 0.12, length: S * 0.92, width: S * 0.4 },
				],
				sinus: 0.5,
			},
			paint,
			rng,
		).shapes,
	);
	const back = lite
		? terminal
		: makeDef('lb', palmateShapes({ lobes: tri(rng), sinus: 0.42 }, { back: true, w }, rng).shapes);
	return { terminal, lateral, back };
}

/**
 * 一片三出复叶：叶柄从 p 朝 a 方向伸出，顶端一片三裂小叶，两侧各一片两裂小叶。
 * 小叶的复用以叶轴为 +x，翻面用「左右镜像再转半圈」得到沿叶轴的镜像。
 */
function compound(
	scene: Scene,
	p: Pt,
	a: number,
	S: number,
	o: { step: number; z: number; back: boolean; leaves: Leaves; rng: Rng; w: number },
): void {
	const { rng, leaves } = o;
	const stalk = S * rng.range(0.75, 0.95);
	const q = add(p, polar(a, stalk));
	const mid = add(p, polar(a + rng.range(-0.08, 0.08), stalk * 0.5));
	const fork = add(p, polar(a, stalk * 0.6));
	const s = rng.range(0.85, 1.05);
	const terminal = o.back ? leaves.back : leaves.terminal;
	scene.add({
		kind: 'leaf',
		step: o.step,
		origin: p,
		z: o.z,
		shapes: [
			{
				path: taper([p, mid, q], [S * 0.06, S * 0.045, S * 0.03], { tip: 0.4 }),
				role: 'body',
				color: 'leaf-deep',
				w: o.w,
			},
		],
		uses: [
			{ def: leaves.lateral, at: fork, rot: a - rng.range(0.85, 1.15), scale: s * 0.85 },
			{
				def: leaves.lateral,
				at: fork,
				rot: a + rng.range(0.85, 1.15) + Math.PI,
				scale: s * 0.85,
				flip: true,
			},
			{ def: terminal, at: q, rot: a, scale: s },
		],
	});
}

const frame = {
	wide: {
		y: [0.74, 0.88],
		f: [
			[0.48, 0.6],
			[0.3, 0.42],
		],
	},
	square: {
		y: [0.8, 0.92],
		f: [
			[0.5, 0.62],
			[0.3, 0.42],
		],
	},
	tall: {
		y: [0.86, 0.94],
		f: [
			[0.46, 0.6],
			[0.24, 0.34],
		],
	},
} as const;

/** 花朝的方向：顺着花梗的末端，再往上偏一些。 */
const facing = (dir: Pt) => {
	const a = angleOf(dir);
	return a + (-Math.PI / 2 - a) * 0.5;
};

function spray(ctx: Ctx, v: Mudan): Pt {
	const { scene, rng, W, H } = ctx;
	const k = Math.min(W, H) / 400;
	const f = frame[ctx.aspect];
	const anchor: Pt = [0, H * rng.range(f.y[0], f.y[1])];
	const F: Pt = [W * rng.range(f.f[0][0], f.f[0][1]), H * rng.range(f.f[1][0], f.f[1][1])];
	// 老枝先平着伸进来，再向上弯到花下。
	const a0 = angleOf(sub(F, anchor)) + rng.range(0.25, 0.45);
	const pts = walk(
		anchor,
		a0,
		dist(anchor, F) * 1.05,
		{ segs: 6, wobble: 0.06, pull: { angle: a0, k: 0.35, target: F } },
		rng,
	);
	const stem = limb(pts, widths(pts, 10 * k, 4.5 * k, 0.08), 0);
	drawLimb(scene, stem, { color: 'bark', tension: 0.9, flatStart: true, entry: { W, H } });

	const L = 60 * k;
	const end = stem.at(1);
	scene.add({
		kind: 'flower',
		step: 100,
		origin: end.p,
		z: 2,
		uses: [
			{
				def: flowerDef(
					'f',
					flowerSpec(v, L, 0.8, 2),
					{ tilt: rng.range(0.65, 0.85), turn: 0 },
					rng.fork('flower'),
				),
				at: end.p,
				rot: facing(end.dir) + Math.PI / 2,
			},
		],
	});

	// 侧梗：一个花苞或一朵半开的花，和大花呼应。
	const t = rng.range(0.45, 0.62);
	const side = rng.chance(0.5) ? -1 : 1;
	const sa = angleOf(stem.at(t).dir) + side * rng.range(0.5, 0.8);
	const sidePts = walk(
		sprout(stem, t),
		Math.max(-2.2, Math.min(0.2, sa)),
		105 * k,
		{ segs: 3, wobble: 0.1, arc: -side * 0.12 },
		rng,
	);
	const stalk = limb(sidePts, widths(sidePts, 4 * k, 2.6 * k), 1 + t);
	drawLimb(scene, stalk, { color: 'stem', tension: 1, w: 1.2 });
	const tip = stalk.at(1);
	const half = rng.chance(0.5);
	scene.add({
		kind: half ? 'flower' : 'bud',
		step: 101,
		origin: tip.p,
		z: 2,
		uses: [
			{
				def: half
					? flowerDef('h', halfSpec(v, L * 0.62, 0.8), { tilt: 1.2, turn: 0 }, rng.fork('half'))
					: makeDef(
							'b',
							pearl({
								r: L * 0.24,
								body: v.hue,
								edge: hueKey(v.hue, 'edge'),
								tint: hueKey(v.hue, 'deep'),
								calyx: 'leaf',
								w: 0.8,
								tall: 1.35,
								sepal: 1,
							}),
						),
				at: tip.p,
				rot: facing(tip.dir) + Math.PI / 2,
			},
		],
	});

	// 复叶：沿主枝与侧梗左右交替，往外略垂。最靠近花的一片压在花前，拉开前后。
	const leaves = leafDefs(48 * k, 0.8, rng.fork('leaves'));
	const spots: { l: typeof stem; t: number }[] = [
		{ l: stem, t: rng.range(0.22, 0.34) },
		{ l: stem, t: rng.range(0.42, 0.55) },
		{ l: stem, t: rng.range(0.68, 0.8) },
		{ l: stalk, t: rng.range(0.35, 0.6) },
	];
	if (rng.chance(0.6)) spots.push({ l: stalk, t: rng.range(0.7, 0.85) });
	let flip = rng.sign();
	spots.forEach(({ l, t: lt }, i) => {
		const { p, dir } = l.at(lt);
		const a = angleOf(dir) + flip * rng.range(0.9, 1.3);
		const droop = a + (Math.PI / 2 - a) * 0.15;
		compound(scene, p, droop, 48 * k * rng.range(0.85, 1.05), {
			step: 3 + lt + i * 0.01,
			z: 1,
			back: rng.chance(0.25),
			leaves,
			rng,
			w: 0.8,
		});
		flip = -flip as 1 | -1;
	});
	return anchor;
}

function sprig(ctx: Ctx, v: Mudan): Pt {
	const { scene, rng } = ctx;
	const anchor: Pt = [0, 120 * rng.range(0.82, 0.9)];
	const F: Pt = [rng.range(62, 70), rng.range(48, 56)];
	const a0 = angleOf(sub(F, anchor)) + 0.35;
	const pts = walk(
		anchor,
		a0,
		dist(anchor, F) * 1.05,
		{ segs: 4, wobble: 0.05, pull: { angle: a0, k: 0.4, target: F } },
		rng,
	);
	const stem = limb(pts, widths(pts, 4.5, 2.6, 0.05), 0);
	drawLimb(scene, stem, { color: 'bark', flatStart: true, entry: { W: 120, H: 120 }, w: 1.3 });
	const leaves = leafDefs(24, 1, rng.fork('leaves'), true);
	const at = stem.at(rng.range(0.3, 0.45));
	compound(scene, at.p, angleOf(at.dir) + 1.1, 22, {
		step: 2,
		z: 1,
		back: false,
		leaves,
		rng,
		w: 1,
	});
	const end = stem.at(1);
	scene.add({
		kind: 'flower',
		step: 10,
		origin: end.p,
		z: 2,
		uses: [
			{
				def: flowerDef('f', flowerSpec(v, 26, 1, 1), { tilt: 0.7, turn: 0 }, rng.fork('flower')),
				at: end.p,
				rot: facing(end.dir) + Math.PI / 2,
			},
		],
	});
	return anchor;
}

function bloom(ctx: Ctx, v: Mudan): Pt {
	const def = flowerDef('f', flowerSpec(v, 12.5, 0.9, 0), { tilt: 0.35, turn: 0 }, ctx.rng);
	ctx.scene.add({
		kind: 'flower',
		step: 0,
		origin: [16, 16],
		z: 0,
		uses: [{ def, at: [16, 17], rot: ctx.rng.range(-0.3, 0.3) }],
	});
	return [16, 16];
}

export const mudan: Species<Mudan> = {
	variety(rng) {
		let x = rng();
		for (const kind of kinds) {
			x -= kind.weight;
			if (x < 0) return { label: kind.label, hue: kind.hue };
		}
		return { label: '胭脂', hue: 'crimson' };
	},
	spray,
	sprig,
	bloom,
};
