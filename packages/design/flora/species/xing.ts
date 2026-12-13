/**
 * 二月 · 杏。写法最近梅，区别在四处：枝比梅直而软、少刺；花成簇而密；
 * 花萼是暗红色并向后翻，瓣与瓣之间露出红来；花色随开放由粉到白，花苞比花更红。
 * 先花后叶，有的枝梢带一两片初展的小叶。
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
import { angleOf, blob, deg, dist, type Pt, polar, sub } from '../geom.ts';
import { leafShapes } from '../leaf.ts';
import type { ColorKey } from '../paint.ts';
import type { View } from '../petal.ts';
import { type Def, makeDef } from '../scene.ts';
import type { Ctx, Species, Variety } from '../species.ts';

/** 一个品种的三种花色：盛开的、初开的、花苞，各取本色与分染色。 */
interface Xing extends Variety {
	full: [ColorKey, ColorKey];
	fresh: [ColorKey, ColorKey];
	bud: [ColorKey, ColorKey];
	/** 枝梢是否带初展的小叶。 */
	leafy: boolean;
}

const kinds: readonly (Omit<Xing, 'leafy'> & { weight: number })[] = [
	{
		label: '杏花',
		full: ['white', 'pink'],
		fresh: ['pink', 'pink-deep'],
		bud: ['pink-deep', 'crimson'],
		weight: 0.4,
	},
	{
		label: '白杏',
		full: ['white', 'white-deep'],
		fresh: ['white', 'pink'],
		bud: ['pink', 'pink-deep'],
		weight: 0.24,
	},
	{
		label: '红杏',
		full: ['pink', 'pink-deep'],
		fresh: ['pink-deep', 'crimson'],
		bud: ['crimson', 'crimson-deep'],
		weight: 0.36,
	},
];

type Stage = 'full' | 'fresh';

/**
 * 一朵杏花：外圈是向后翻的红萼，里圈是五片圆瓣，瓣根分染，花心一簇短花丝。
 * size 是瓣长；w 是勾线宽；stamens 是花丝数。
 */
function flowerSpec(
	v: Xing,
	stage: Stage,
	size: number,
	w: number,
	stamens: number,
	lite = false,
): FlowerSpec {
	const [body, tint] = v[stage];
	return {
		rings: [
			{
				n: 5,
				form: {
					length: size * 0.52,
					width: size * 0.4,
					widest: 0.5,
					fullness: 0.6,
					base: 0.3,
					tip: 'point',
					points: 2,
				},
				lift: -0.55,
				r0: size * 0.1,
				phase: 0.5,
				jitter: 0.25,
				colors: { body: 'calyx' },
				w,
			},
			{
				n: 5,
				form: {
					length: size,
					width: size * 1.04,
					widest: 0.6,
					fullness: 0.46,
					base: 0.34,
					...(lite ? { points: 2 } : {}),
				},
				lift: 0.18,
				cup: 0.3,
				r0: size * 0.14,
				jitter: 0.4,
				colors: { body, edge: 'pink-edge', tint },
				tint: { region: 'root', amount: stage === 'full' ? 0.34 : 0.46, opacity: 0.85 },
				w,
			},
		],
		stamens: {
			count: stamens,
			length: size * 0.5,
			lift: 0.8,
			r0: size * 0.07,
			filament: 'filament',
			anther: 'gold',
			dot: Math.max(1, size * 0.085),
			w: Math.max(0.3, size * 0.028),
		},
	};
}

/** 花苞：瓣合拢成红珠，萼向外翻。open 越大越松。 */
function budSpec(v: Xing, size: number, w: number, open: number): FlowerSpec {
	const [body, tint] = v.bud;
	return {
		rings: [
			{
				n: 5,
				form: {
					length: size * 0.5,
					width: size * 0.42,
					widest: 0.5,
					fullness: 0.6,
					base: 0.3,
					tip: 'point',
				},
				lift: 0.35 - open * 0.7,
				r0: size * 0.1,
				phase: 0.5,
				jitter: 0.2,
				colors: { body: 'calyx' },
				w,
			},
			{
				n: 5,
				form: { length: size * 0.74, width: size * 0.84, widest: 0.6, fullness: 0.5, base: 0.4 },
				lift: 1.35 - open * 0.55,
				curl: 0.5 - open * 0.3,
				r0: size * 0.1,
				jitter: 0.3,
				colors: { body, edge: 'crimson-edge', tint },
				tint: { region: 'root', amount: 0.5 },
				w,
			},
		],
	};
}

function def(key: string, spec: FlowerSpec, view: View, rng: Rng): Def {
	const built = buildFlower(spec, view, rng);
	return { key, shapes: built.shapes, r: built.r };
}

/**
 * 一套花：盛开的正面花、初开的半侧花、侧转的花、两种苞。lite 给小枝用，只留正面花与圆苞。
 * 盛开的偏白，初开的偏粉，所以同一簇里颜色有深浅。
 */
function blooms(v: Xing, size: number, w: number, stamens: number, rng: Rng, lite = false): Blooms {
	const front = def(
		'f0',
		flowerSpec(v, 'full', size * 1.1, w, stamens, lite),
		{ tilt: 0.16, turn: 0 },
		rng,
	);
	const [bBody, bTint] = v.bud;
	const round: Def = {
		key: 'b0',
		shapes: pearl({
			r: size * 0.42,
			body: bBody,
			edge: 'crimson-edge',
			tint: bTint,
			calyx: 'calyx',
			w,
		}),
		r: size * 0.92,
	};
	if (lite)
		return {
			front,
			turned: [def('f1', flowerSpec(v, 'fresh', size, w, 0, true), { tilt: 0.9, turn: 0 }, rng)],
			buds: [round],
		};
	return {
		front,
		turned: [
			def('f1', flowerSpec(v, 'fresh', size, w, stamens / 2, true), { tilt: 0.7, turn: 0 }, rng),
			def(
				'f3',
				flowerSpec(v, 'full', size * 0.95, w, stamens / 2, true),
				{ tilt: 2.4, turn: 0 },
				rng,
			),
		],
		buds: [round, def('b1', budSpec(v, size, w, 0.6), { tilt: 1.3, turn: 0 }, rng)],
	};
}

/** 初展的小叶：卵形、渐尖、细齿，两种朝向。只有 leafy 的品种才用，数量很少。 */
function leafDefs(size: number, rng: Rng): { face: Def; back: Def } {
	const form = {
		length: size,
		width: size * 0.66,
		widest: 0.4,
		fullness: 0.6,
		acumen: 0.22,
		serrate: { count: 5, depth: 0.05 },
		stalk: size * 0.18,
		bend: size * 0.06,
	};
	const r = rng.fork('leaf');
	return {
		face: makeDef('lf', leafShapes(form, { halfTint: true, w: 0.8 }, r).shapes),
		back: makeDef('lb', leafShapes(form, { back: true, w: 0.8 }, r).shapes),
	};
}

/** 各比例下入画点的高度与老干梢头的落点（按画框的比例）。 */
const frame = {
	wide: {
		y: [0.62, 0.8],
		to: [
			[0.7, 0.84],
			[0.3, 0.48],
		],
	},
	square: {
		y: [0.68, 0.84],
		to: [
			[0.66, 0.84],
			[0.28, 0.46],
		],
	},
	tall: {
		y: [0.8, 0.92],
		to: [
			[0.6, 0.78],
			[0.24, 0.4],
		],
	},
} as const;

/** 沿枝放几片初展的小叶，朝外下垂，避开已经着花的地方。叶数很少，只是先花后叶的一点意思。 */
function scatterLeaves(
	ctx: Ctx,
	limbs: readonly Limb[],
	taken: readonly { p: Pt; r: number }[],
	size: number,
	count: number,
	rng: Rng,
): void {
	const defs = leafDefs(size, rng);
	let placed = 0;
	for (let tries = 0; tries < count * 10 && placed < count; tries++) {
		const l = limbs[rng.int(1, limbs.length - 1)] as Limb;
		const t = rng.range(0.3, 0.95);
		const { p, dir } = l.at(t);
		if (taken.some((q) => dist(p, q.p) < q.r + size * 0.55)) continue;
		const a = angleOf(dir) + rng.sign() * rng.range(0.5, 0.9);
		const tip: Pt = [p[0] + Math.cos(a) * size, p[1] + Math.sin(a) * size];
		if (taken.some((q) => dist(tip, q.p) < q.r * 0.8)) continue;
		placed++;
		ctx.scene.add({
			kind: 'leaf',
			step: l.step + t,
			origin: p,
			z: 1,
			uses: [
				{
					def: rng.chance(0.5) ? defs.back : defs.face,
					at: p,
					rot: a,
					scale: rng.range(0.85, 1.05),
				},
			],
		});
	}
}

function spray(ctx: Ctx, v: Xing): Pt {
	const { scene, rng, W, H } = ctx;
	const m = Math.min(W, H);
	const f = frame[ctx.aspect];
	const anchor: Pt = [0, H * rng.range(f.y[0], f.y[1])];
	const target: Pt = [W * rng.range(f.to[0][0], f.to[0][1]), H * rng.range(f.to[1][0], f.to[1][1])];
	const a0 = angleOf(sub(target, anchor)) + rng.range(-0.12, 0.12);
	const length = dist(anchor, target) * 1.1;
	const w0 = m * rng.range(0.04, 0.05);
	const k = m / 400;

	// 老干：较直，只在节上微折，梢头收细。
	const trunkPts = walk(
		anchor,
		a0,
		length,
		{
			segs: 4,
			wobble: 0.07,
			kink: { chance: 0.4, angle: deg(15) },
			pull: { angle: a0, k: 0.4, target },
		},
		rng,
	);
	const trunk = limb(trunkPts, widths(trunkPts, w0, 1.1 * k, 0.1), 0);
	const limbs: Limb[] = [trunk];
	const extras = new Map<Limb, ReturnType<typeof mossShape>[]>();

	// 分枝：柔而向上弯，每根上再出一两根细梢，花就开在这些梢上。
	const forks = rng.int(3, 4);
	for (let i = 0; i < forks; i++) {
		const t = rng.range(0.22, 0.74);
		const side = i % 2 === 0 ? -1 : 1;
		const a = sideAngle(trunk, t, side, deg(rng.range(24, 42)));
		const pts = walk(
			sprout(trunk, t),
			a,
			length * rng.range(0.3, 0.5),
			{
				segs: 3,
				wobble: 0.08,
				kink: { chance: 0.3, angle: deg(12) },
				pull: { angle: a, k: 0.3 },
				arc: side < 0 ? 0.1 : -0.1,
			},
			rng,
		);
		const child = limb(
			pts,
			widths(pts, Math.max(trunk.at(t).w * 0.55, 2.8 * k), 1.3 * k, 0.08),
			1 + t,
		);
		limbs.push(child);
		const twigs = rng.int(1, 2);
		for (let j = 0; j < twigs; j++) {
			const t2 = rng.range(0.3, 0.8);
			const a2 = sideAngle(child, t2, j % 2 === 0 ? 1 : -1, deg(rng.range(28, 55)));
			const pts2 = walk(
				sprout(child, t2),
				a2,
				length * rng.range(0.1, 0.2),
				{ segs: 2, wobble: 0.1, arc: rng.range(-0.12, 0.12) },
				rng,
			);
			limbs.push(
				limb(pts2, widths(pts2, Math.max(child.at(t2).w * 0.6, 1.8 * k), 0.9 * k), 2 + t2),
			);
		}
	}
	// 一根直出的新条，比梅的短而细。
	{
		const t = rng.range(0.4, 0.68);
		const a = deg(ctx.aspect === 'wide' ? rng.range(-55, -34) : rng.range(-86, -64));
		const reach = m * rng.range(0.2, 0.3);
		const pts = walk(sprout(trunk, t), a, reach, { segs: 3, wobble: 0.04, arc: 0.05 }, rng);
		limbs.push(limb(pts, widths(pts, Math.min(trunk.at(t).w * 0.36, 3 * k), 0.5 * k, 0), 1.5 + t));
	}

	const sites: Site[] = [];
	const r = 18.5 * k;
	for (const l of limbs) {
		sites.push(...alongSites(l, 22 * k, l === trunk ? 0.6 : 0.15, r, rng));
	}
	const mossSize = Math.max(1.2, w0 * 0.06);
	extras.set(trunk, [mossShape(moss(trunk, rng.int(4, 7), mossSize, rng), mossSize)]);

	limbs.forEach((l, i) => {
		drawLimb(scene, l, {
			color: 'bark',
			tension: 0.7,
			flatStart: i === 0,
			extra: extras.get(l) ?? [],
			w: 1.6,
			entry: { W, H },
		});
	});
	const b = blooms(v, 17 * k, 0.8, 14, rng.fork('blooms'));
	const focus: Pt = [W * rng.range(0.38, 0.55), H * rng.range(0.3, 0.45)];
	const taken = blossom(
		scene,
		sites,
		b,
		{
			focus,
			open: rng.int(10, 14),
			buds: rng.int(7, 10),
			r,
			anchor,
			overlap: 0.62,
			frontShare: 0.25,
			tipBuds: true,
		},
		rng,
	);
	if (v.leafy) scatterLeaves(ctx, limbs, taken, 27 * k, rng.int(2, 3), rng.fork('leaves'));
	return anchor;
}

function sprig(ctx: Ctx, v: Xing): Pt {
	const { scene, rng } = ctx;
	const anchor: Pt = [0, 120 * rng.range(0.7, 0.8)];
	const a0 = deg(rng.range(-40, -26));
	const pts = walk(
		anchor,
		a0,
		100,
		{ segs: 3, wobble: 0.06, kink: { chance: 0.4, angle: deg(14) }, pull: { angle: a0, k: 0.4 } },
		rng,
	);
	const main = limb(pts, widths(pts, 5, 1, 0.1), 0);
	const t = rng.range(0.4, 0.6);
	const a = sideAngle(main, t, -1, deg(rng.range(32, 50)));
	const twigPts = walk(
		sprout(main, t),
		a,
		rng.range(26, 36),
		{ segs: 2, wobble: 0.08, arc: 0.1 },
		rng,
	);
	const twig = limb(twigPts, widths(twigPts, 2.2, 0.8), 1 + t);
	drawLimb(scene, main, {
		color: 'bark',
		tension: 0.7,
		flatStart: true,
		w: 1.5,
		entry: { W: 120, H: 120 },
		extra: [mossShape(moss(main, 3, 1.4, rng), 1.4)],
	});
	drawLimb(scene, twig, { color: 'bark', tension: 0.7, w: 1.3 });
	const b = blooms(v, 11.5, 0.9, 8, rng.fork('blooms'), true);
	const sites: Site[] = [
		...alongSites(main, 17, 0.3, 11, rng),
		...alongSites(twig, 15, 0.2, 11, rng),
	];
	blossom(
		scene,
		sites,
		b,
		{
			focus: [60, 50],
			open: 5,
			buds: 3,
			r: 11,
			anchor,
			overlap: 0.6,
			frontShare: 0.4,
			tipBuds: true,
		},
		rng,
	);
	return anchor;
}

/** 单朵：五片圆瓣压在一圈红萼上，萼尖从瓣缝里露出来；花心一点深粉与几根短蕊，线相对粗。 */
function bloom(ctx: Ctx, v: Xing): Pt {
	const size = 12.5;
	const [body] = v.full;
	const spec: FlowerSpec = {
		rings: [
			{
				n: 5,
				form: {
					length: size,
					width: size * 1.04,
					widest: 0.6,
					fullness: 0.46,
					base: 0.32,
					points: 2,
				},
				lift: 0.15,
				r0: size * 0.12,
				jitter: 0.3,
				colors: { body, edge: 'pink-edge' },
				w: 1,
			},
		],
		stamens: {
			count: 5,
			length: size * 0.5,
			lift: 0.9,
			z0: size * 0.3,
			filament: 'filament',
			anther: 'gold',
			dot: 1.7,
			w: 0.5,
		},
	};
	const built = buildFlower(spec, { tilt: 0.12, turn: 0 }, ctx.rng);
	// 红萼一整块画成十角的星，五个尖落在瓣缝上，比五片分开的萼省一半体积。
	const star: Pt[] = [];
	for (let i = 0; i < 10; i++) {
		const a = (i / 10) * Math.PI * 2;
		star.push(polar(a, i % 2 === 1 ? size * 1.02 : size * 0.4));
	}
	const shapes = [
		{ path: blob(star, 0.5), role: 'body' as const, color: 'calyx' as const, w: 0.8 },
		...built.shapes,
	];
	ctx.scene.add({
		kind: 'flower',
		step: 0,
		origin: [16, 16],
		z: 0,
		uses: [
			{
				def: { key: 'f', shapes, r: built.r },
				at: [16, 16],
				rot: ctx.rng.range(-0.6, 0.6),
			},
		],
	});
	return [16, 16];
}

export const xing: Species<Xing> = {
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
		return {
			label: picked.label,
			full: picked.full,
			fresh: picked.fresh,
			bud: picked.bud,
			leafy: rng.chance(0.4),
		};
	},
	spray,
	sprig,
	bloom,
};
