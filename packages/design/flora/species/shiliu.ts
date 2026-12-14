/**
 * 五月 · 石榴。木本，枝细而硬、转折成锯齿，梢头带刺；花朱红到橙红，开在枝梢，
 * 底下是肉质的筒状花萼，顶端裂成六片尖萼；花瓣薄而皱，花心一团黄蕊；
 * 叶小而光亮，长圆形，对生；枝上还结着顶着萼冠的小果与筒状的花苞。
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
import { buildFlower, type FlowerSpec, type Ring } from '../flower.ts';
import { add, angleOf, blob, deg, dist, Path, type Pt, polar, sub, taper } from '../geom.ts';
import { leafShapes } from '../leaf.ts';
import { type ColorKey, type Hue, hueKey } from '../paint.ts';
import { project, type View } from '../petal.ts';
import { type Def, makeDef, type Shape } from '../scene.ts';
import type { Ctx, Species, Variety } from '../species.ts';

/** 一个品种：花瓣的色系、肉质花萼的颜色，以及是不是重瓣。 */
interface Shiliu extends Variety {
	hue: Hue;
	calyx: ColorKey;
	calyxEdge: ColorKey;
	/** 果的底色与晕染。 */
	fruit: [ColorKey, ColorKey];
	double: boolean;
}

const kinds: readonly (Omit<Shiliu, 'double'> & { weight: number; double: number })[] = [
	{
		label: '红石榴',
		hue: 'vermilion',
		calyx: 'vermilion-deep',
		calyxEdge: 'vermilion-edge',
		fruit: ['yellow', 'vermilion'],
		weight: 0.5,
		double: 0.3,
	},
	{
		label: '白石榴',
		hue: 'white',
		calyx: 'calyx-green',
		calyxEdge: 'leaf-edge',
		fruit: ['yellow', 'white'],
		weight: 0.2,
		double: 0.2,
	},
	{
		label: '黄石榴',
		hue: 'yellow',
		calyx: 'yellow-deep',
		calyxEdge: 'yellow-edge',
		fruit: ['yellow', 'yellow-deep'],
		weight: 0.14,
		double: 0.2,
	},
	{
		label: '玛瑙石榴',
		hue: 'crimson',
		calyx: 'crimson-deep',
		calyxEdge: 'crimson-edge',
		fruit: ['yellow', 'crimson'],
		weight: 0.16,
		double: 0.2,
	},
];

/** 点集的凸包（单调链），筒状花萼的外轮廓取它。 */
function hull(pts: readonly Pt[]): Pt[] {
	const s = [...pts].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
	const cross = (o: Pt, a: Pt, b: Pt) =>
		(a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
	const build = (list: readonly Pt[]) => {
		const out: Pt[] = [];
		for (const p of list) {
			while (out.length >= 2 && cross(out[out.length - 2] as Pt, out[out.length - 1] as Pt, p) <= 0)
				out.pop();
			out.push(p);
		}
		out.pop();
		return out;
	};
	return [...build(s), ...build([...s].reverse())];
}

/** 肉质的花萼：下细上鼓的筒，筒口一圈六个尖齿。齿分前后两半，后半跟筒一起垫在花下，前半盖在花瓣根上。 */
function calyx(
	v: Shiliu,
	size: number,
	view: View,
	w: number,
	lean: number,
	rng: Rng,
	full = true,
): { under: Shape[]; over: Shape } {
	const H = size * 0.5;
	const pts: Pt[] = [];
	for (let i = 0; i < 8; i++) {
		const a = (i / 8) * Math.PI * 2;
		const c = Math.cos(a);
		const s = Math.sin(a);
		for (const [r, z] of [
			[size * 0.07, -size * 0.06],
			[size * 0.2, H * 0.5],
			[size * 0.22, H * 0.9],
		] as const)
			pts.push(project(c * r, s * r, z, view).p);
	}
	const rm = size * 0.22;
	const phase = rng.range(0, Math.PI / 3);
	const half = (from: number): Shape => {
		const at = (a: number, r: number, z: number): Pt =>
			project(Math.cos(a) * r, Math.sin(a) * r, z, view).p;
		const path = new Path();
		for (let i = 0; i <= 3; i++) {
			const a = from + phase + (i * Math.PI) / 3;
			const base = at(a, rm, H * 0.92);
			if (i === 0) path.M(base);
			else path.L(base);
			if (i < 3) {
				const mid = from + phase + ((i + 0.5) * Math.PI) / 3;
				path.L(at(mid, rm * (1 + lean), H + size * 0.3));
			}
		}
		path.L(at(from + phase + Math.PI, rm, H * 0.7)).L(at(from + phase, rm, H * 0.7));
		return { path: path.Z(), role: 'body', color: v.calyx, edge: v.calyxEdge, w };
	};
	return {
		under: [
			{ path: blob(hull(pts), 0.7), role: 'body', color: v.calyx, edge: v.calyxEdge, w },
			...(full ? [half(Math.PI)] : []),
		],
		over: half(0),
	};
}

/**
 * 一朵花的各圈：六片尖萼立在筒口，薄而皱的花瓣从萼里喇叭似的翻出来，花心一团黄蕊。
 * level 0 是小图用的一圈瓣，1 加一圈里瓣，2 是大图里的整套（重瓣再加一圈短瓣）。
 */
function flowerSpec(v: Shiliu, size: number, w: number, level: -1 | 0 | 1 | 2): FlowerSpec {
	const H = size * 0.5;
	const rt = size * 0.2;
	const edge = hueKey(v.hue, 'edge');
	const deep = hueKey(v.hue, 'deep');
	const petal = (
		n: number,
		length: number,
		o: Pick<Ring, 'lift' | 'curl' | 'r0' | 'z0' | 'phase'>,
		body: ColorKey,
		points: number,
	): Ring => ({
		n,
		form: {
			length,
			width: length * 0.95,
			widest: 0.62,
			fullness: 0.5,
			base: 0.3,
			tip: points > 2 ? 'ruffle' : 'round',
			teeth: 0.08,
			points,
		},
		cup: 0.35,
		jitter: 0.55,
		colors: { body, edge, tint: deep },
		w,
		...o,
	});
	const mini = level < 0;
	const rings: Ring[] = [
		{
			...petal(
				mini ? 4 : level <= 1 ? 5 : 6,
				size * 0.82,
				{ lift: 0.72, curl: -0.5, r0: rt * 0.5, z0: H },
				v.hue,
				mini ? 2 : level < 2 ? 3 : 4,
			),
			...(mini ? {} : { tint: { region: 'root' as const, amount: 0.4, opacity: 0.7 } }),
		},
	];
	if (level > 0)
		rings.push(
			petal(
				4,
				size * 0.58,
				{ lift: 0.95, curl: -0.25, r0: rt * 0.3, z0: H, phase: 0.5 },
				v.hue === 'white' ? 'white-deep' : deep,
				3,
			),
		);
	if (v.double && level === 2)
		rings.push(
			petal(4, size * 0.4, { lift: 1.15, curl: -0.1, r0: rt * 0.2, z0: H + size * 0.04 }, v.hue, 3),
		);
	return {
		rings,
		stamens: {
			count: level <= 0 ? (mini ? 4 : 6) : 12,
			length: size * 0.42,
			lift: 1.15,
			r0: rt * 0.2,
			z0: H,
			filament: v.hue === 'yellow' ? 'yellow-deep' : 'filament',
			anther: 'gold',
			dot: Math.max(1.1, size * 0.07),
			w: Math.max(0.3, size * 0.02),
		},
	};
}

function flowerDef(
	key: string,
	v: Shiliu,
	size: number,
	w: number,
	view: View,
	level: -1 | 0 | 1 | 2,
	rng: Rng,
): Def {
	const built = buildFlower(flowerSpec(v, size, w, level), view, rng);
	const c = calyx(v, size, view, w, 0.1, rng, level >= 0);
	return makeDef(key, [...c.under, ...built.shapes, c.over]);
}

/** 筒状花苞：花萼筒顶上六片尖萼合拢，筒口露出一点皱起的瓣。open 时萼片略张开。 */
function budDef(key: string, v: Shiliu, size: number, w: number, open: boolean, rng: Rng): Def {
	const view: View = { tilt: open ? 1.25 : 1.45, turn: 0 };
	const H = size * 0.52;
	const rt = size * 0.17;
	const spec: FlowerSpec = {
		rings: [
			{
				n: 3,
				form: {
					length: size * 0.7,
					width: size * 0.5,
					widest: 0.55,
					fullness: 0.6,
					base: 0.3,
					tip: 'round',
					points: 2,
				},
				lift: 1.28,
				curl: 0.12,
				cup: 0.3,
				r0: rt * 0.3,
				z0: H * 0.9,
				jitter: 0.4,
				colors: { body: v.hue, edge: hueKey(v.hue, 'edge') },
				w,
			},
		],
	};
	const built = buildFlower(spec, view, rng);
	const c = calyx(v, size, view, w, open ? 0.15 : -0.55, rng);
	return makeDef(key, [...c.under, ...built.shapes, c.over]);
}

/** 小果：圆润的一粒，一侧晕红，顶着尖齿的萼冠。原点在果柄的根，果在上方。 */
function fruitDef(key: string, v: Shiliu, r: number, w: number): Def {
	const c: Pt = [0, -r * 1.05];
	const ball: Pt[] = [];
	for (let i = 0; i < 6; i++) {
		const a = (i / 6) * Math.PI * 2;
		ball.push([c[0] + Math.cos(a) * r, c[1] + Math.sin(a) * r * 0.92]);
	}
	const top = c[1] - r * 0.78;
	const crown: Pt[] = [
		[-r * 0.46, top + r * 0.2],
		[-r * 0.52, top - r * 0.4],
		[-r * 0.16, top - r * 0.05],
		[0, top - r * 0.6],
		[r * 0.16, top - r * 0.05],
		[r * 0.52, top - r * 0.4],
		[r * 0.46, top + r * 0.2],
	];
	return makeDef(key, [
		{ path: blob(ball), role: 'body', color: v.fruit[0], edge: 'bark', w },
		{
			path: blob([
				[c[0] + r * 0.2, c[1] - r * 0.7],
				[c[0] + r * 0.9, c[1] - r * 0.1],
				[c[0] + r * 0.2, c[1] + r * 0.7],
			]),
			role: 'tint',
			color: v.fruit[1],
			opacity: 0.85,
		},
		{ path: blob(crown, 0.4), role: 'body', color: v.calyx, edge: v.calyxEdge, w },
	]);
}

/** 一套花：正面花、一种侧转的花，筒状的花苞与一枚小果。lite 给小枝用，只留一朵侧花与一种苞。 */
function blooms(v: Shiliu, size: number, w: number, rng: Rng, lite = false): Blooms {
	const fruit = fruitDef('b2', v, size * 0.46, w);
	if (lite)
		return {
			front: flowerDef('f0', v, size * 1.06, w, { tilt: 0.95, turn: 0 }, -1, rng),
			turned: [],
			buds: [budDef('b0', v, size * 0.62, w, false, rng), fruit],
		};
	return {
		front: flowerDef('f0', v, size * 1.1, w, { tilt: 0.85, turn: 0 }, v.double ? 2 : 1, rng),
		turned: [flowerDef('f1', v, size, w, { tilt: 1.2, turn: 0 }, 0, rng)],
		buds: [budDef('b0', v, size * 0.66, w, false, rng), fruit],
	};
}

/** 长圆形的小叶：两头略尖，叶面光亮，沿中脉一半染深。 */
function leafDefs(size: number, w: number, rng: Rng, turned: boolean): { face: Def; back: Def } {
	const form = {
		length: size,
		width: size * 0.36,
		widest: 0.5,
		fullness: 0.62,
		acumen: 0.16,
		stalk: size * 0.07,
		bend: 0.25,
	};
	const r = rng.fork('leaf');
	const face = makeDef('lf', leafShapes(form, { halfTint: true, w }, r).shapes);
	return {
		face,
		back: turned ? makeDef('lb', leafShapes(form, { back: true, w }, r).shapes) : face,
	};
}

/** 沿枝一节一节地对生小叶，一节两片；让开已经着花的位置，枝梢顶一对。 */
function leaves(
	scene: Ctx['scene'],
	limbs: readonly Limb[],
	taken: readonly { p: Pt; r: number }[],
	size: number,
	gap: number,
	w: number,
	rng: Rng,
	turned = true,
	bare: ReadonlySet<Limb> = new Set(),
): void {
	const defs = leafDefs(size, w, rng, turned);
	const put = (l: Limb, t: number, a: number, scale: number, flip: boolean) => {
		const { p } = l.at(t);
		scene.add({
			kind: 'leaf',
			step: l.step + t,
			origin: p,
			z: 1,
			uses: [
				{
					def: turned && rng.chance(0.2) ? defs.back : defs.face,
					at: p,
					rot: a,
					scale,
					flip,
				},
			],
		});
	};
	for (const [i, l] of limbs.entries()) {
		for (
			let t = i === 0 ? rng.range(0.36, 0.5) : rng.range(0.1, 0.26);
			t < (bare.has(l) ? 0 : 0.9);
			t += (gap / 100) * rng.range(0.9, 1.2)
		) {
			const { p, dir } = l.at(t);
			if (taken.some((q) => dist(p, q.p) < q.r * 0.7)) continue;
			const open = rng.range(1.0, 1.35);
			const base = angleOf(dir);
			const s = rng.range(0.85, 1.05);
			put(l, t, base - open, s, false);
			put(l, t + 0.005, base + open, s * rng.range(0.85, 1.05), true);
		}
		// 梢头的一对：夹着枝向张开，枝梢一般再顶着一片。
		{
			const { p, dir } = l.at(1);
			if (taken.some((q) => dist(p, q.p) < q.r * 0.8)) continue;
			const base = angleOf(dir);
			put(l, 0.97, base - rng.range(0.5, 0.8), rng.range(0.8, 0.95), false);
			put(l, 0.97, base + rng.range(0.5, 0.8), rng.range(0.8, 0.95), true);
		}
	}
}

/** 枝上的短刺：沿枝取几处，斜着细细地翘出去，梢头一根最长。 */
function thorns(l: Limb, count: number, size: number, rng: Rng): Shape[] {
	const out: Shape[] = [];
	for (let i = 0; i < count; i++) {
		const t = rng.range(0.25, 0.95);
		const { p, dir, w } = l.at(t);
		const side = rng.sign();
		const a = angleOf(dir) + side * rng.range(0.9, 1.25);
		const base = add(p, polar(a, w * 0.3));
		const tip = add(base, polar(a, size * rng.range(0.7, 1.2)));
		out.push({
			path: taper([base, tip], [Math.max(0.8, w * 0.5), 0.2], { tip: 1 }),
			role: 'body',
			color: 'bark',
		});
	}
	return out;
}

/** 各比例下入画点的高度与老枝梢头的落点（按画框的比例）。 */
const frame = {
	wide: {
		y: [0.62, 0.8],
		to: [
			[0.72, 0.88],
			[0.2, 0.4],
		],
	},
	square: {
		y: [0.66, 0.84],
		to: [
			[0.68, 0.86],
			[0.2, 0.38],
		],
	},
	tall: {
		y: [0.78, 0.92],
		to: [
			[0.6, 0.8],
			[0.14, 0.3],
		],
	},
} as const;

/** 石榴的枝硬而直，每节一折，折成锯齿。 */
const zig = (angle: number, chance = 0.85) => ({ chance, angle: deg(angle) });

function spray(ctx: Ctx, v: Shiliu): Pt {
	const { scene, rng, W, H } = ctx;
	const m = Math.min(W, H);
	const f = frame[ctx.aspect];
	const anchor: Pt = [0, H * rng.range(f.y[0], f.y[1])];
	const target: Pt = [W * rng.range(f.to[0][0], f.to[0][1]), H * rng.range(f.to[1][0], f.to[1][1])];
	const a0 = angleOf(sub(target, anchor)) + rng.range(-0.1, 0.1);
	const length = dist(anchor, target);
	const w0 = m * rng.range(0.03, 0.04);
	const k = m / 400;

	const trunkPts = walk(
		anchor,
		a0,
		length,
		{
			segs: 6,
			wobble: 0.05,
			kink: zig(30, 0.9),
			pull: { angle: a0, k: 0.45, target },
		},
		rng,
	);
	const trunk = limb(trunkPts, widths(trunkPts, w0, 1.8 * k, 0.1), 0);
	const limbs: Limb[] = [trunk];
	const twigSet = new Set<Limb>();

	// 斜出的分枝：硬挺，同样一节一折，梢头开花结果。
	const forks = 3 + (rng.chance(0.5) ? 1 : 0);
	for (let i = 0; i < forks; i++) {
		const t = rng.range(0.18, 0.7);
		const side = i % 2 === 0 ? -1 : 1;
		const a = sideAngle(trunk, t, side, deg(side < 0 ? rng.range(32, 50) : rng.range(18, 32)));
		const pts = walk(
			sprout(trunk, t),
			a,
			length * rng.range(0.28, 0.42),
			{ segs: 3, wobble: 0.05, kink: zig(22, 0.8), pull: { angle: a, k: 0.25 } },
			rng,
		);
		const child = limb(
			pts,
			widths(pts, Math.max(trunk.at(t).w * 0.55, 3 * k), 1.4 * k, 0.08),
			1 + t,
		);
		limbs.push(child);
		const twigs = rng.int(0, 1) + (i === 0 ? 1 : 0);
		for (let j = 0; j < twigs; j++) {
			const t2 = rng.range(0.4, 0.8);
			const a2 = sideAngle(child, t2, j % 2 === 0 ? 1 : -1, deg(rng.range(36, 56)));
			const pts2 = walk(
				sprout(child, t2),
				a2,
				length * rng.range(0.1, 0.17),
				{ segs: 2, wobble: 0.06, kink: zig(18, 0.6) },
				rng,
			);
			const twig = limb(
				pts2,
				widths(pts2, Math.max(child.at(t2).w * 0.55, 1.6 * k), 1 * k),
				2 + t2,
			);
			limbs.push(twig);
			twigSet.add(twig);
		}
	}

	const sites: Site[] = [];
	const r = 34 * k;
	for (const l of limbs) {
		sites.push(...alongSites(l, 50 * k, l === trunk ? 0.7 : 0.4, r, rng));
	}
	const mossSize = Math.max(1.2, w0 * 0.05);
	limbs.forEach((l, i) => {
		drawLimb(scene, l, {
			color: 'bark',
			tension: 0.35,
			flatStart: i === 0,
			extra: [
				...thorns(l, i === 0 ? 2 : twigSet.has(l) ? 0 : 1, 9 * k, rng),
				...(i === 0 ? [mossShape(moss(trunk, rng.int(3, 5), mossSize, rng), mossSize)] : []),
			],
			w: 1.6,
			entry: { W, H },
		});
	});
	const b = blooms(v, 33 * k, 0.8, rng.fork('blooms'));
	const focus: Pt = [W * rng.range(0.38, 0.55), H * rng.range(0.3, 0.45)];
	const taken = blossom(
		scene,
		sites,
		b,
		{
			focus,
			open: rng.int(4, 5),
			buds: rng.int(2, 4),
			r,
			anchor,
			overlap: 0.72,
			frontShare: 0.34,
			tipBuds: true,
		},
		rng,
	);
	leaves(scene, limbs, taken, 36 * k, 28 * k, 0.8, rng.fork('leaves'), true, twigSet);
	return anchor;
}

function sprig(ctx: Ctx, v: Shiliu): Pt {
	const { scene, rng } = ctx;
	const anchor: Pt = [0, 120 * rng.range(0.7, 0.8)];
	const a0 = deg(rng.range(-42, -28));
	const pts = walk(
		anchor,
		a0,
		98,
		{ segs: 4, wobble: 0.05, kink: zig(24), pull: { angle: a0, k: 0.4 } },
		rng,
	);
	const main = limb(pts, widths(pts, 4.4, 1.2, 0.08), 0);
	const t = rng.range(0.4, 0.58);
	const a = sideAngle(main, t, -1, deg(rng.range(34, 50)));
	const twigPts = walk(
		sprout(main, t),
		a,
		rng.range(26, 34),
		{ segs: 2, wobble: 0.06, kink: zig(18, 0.7) },
		rng,
	);
	const twig = limb(twigPts, widths(twigPts, 2, 0.9), 1 + t);
	drawLimb(scene, main, {
		color: 'bark',
		tension: 0.35,
		flatStart: true,
		w: 1.5,
		entry: { W: 120, H: 120 },
		extra: [...thorns(main, 2, 6, rng), mossShape(moss(main, 3, 1.3, rng), 1.3)],
	});
	drawLimb(scene, twig, { color: 'bark', tension: 0.35, w: 1.3, extra: thorns(twig, 1, 5, rng) });
	const b = blooms(v, 12, 0.9, rng.fork('blooms'), true);
	const sites: Site[] = [
		...alongSites(main, 30, 0.55, 11, rng),
		...alongSites(twig, 26, 0.5, 11, rng),
	];
	const taken = blossom(
		scene,
		sites,
		b,
		{
			focus: [62, 48],
			open: 3,
			buds: 2,
			r: 11,
			anchor,
			overlap: 0.66,
			frontShare: 0.5,
		},
		rng,
	);
	leaves(scene, [main, twig], taken, 24, 40, 0.95, rng.fork('leaves'), false, new Set([twig]));
	return anchor;
}

/**
 * 单朵：斜俯着看，萼筒的尖托着一圈皱起的瓣，花心露出来；小图里只留一圈瓣与花心。
 * 这个角度的花比正面的圆花瘦，尺寸放大些，收进画框时就不必再放大、线也不会跟着变粗。
 */
function bloom(ctx: Ctx, v: Shiliu): Pt {
	const size = 17;
	ctx.scene.add({
		kind: 'flower',
		step: 0,
		origin: [16, 19],
		z: 0,
		uses: [
			{
				def: flowerDef('f', v, size, 1, { tilt: 0.5, turn: 0 }, -1, ctx.rng),
				at: [16, 19],
				rot: ctx.rng.range(-0.5, 0.5),
			},
		],
	});
	return [16, 19];
}

export const shiliu: Species<Shiliu> = {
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
			hue: picked.hue,
			calyx: picked.calyx,
			calyxEdge: picked.calyxEdge,
			fruit: picked.fruit,
			double,
		};
	},
	spray,
	sprig,
	bloom,
};
