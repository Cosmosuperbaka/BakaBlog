/**
 * 八月 · 桂。常绿木本，枝直而稳；叶对生，革质，长椭圆，主脉分明；花极小，四裂，
 * 三五成团地簇生在叶腋，由细梗托着，间杂着圆珠似的花苞。看点是一团团小花与大叶的对比，
 * 所以叶画得大而疏，花团画得密，画眼是最满的一团。金桂金黄，丹桂橙红，银桂淡黄近白。
 */

import type { Rng } from '../../seed.ts';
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
import { buildFlower, type FlowerSpec, strokes } from '../flower.ts';
import { add, angleOf, blob, deg, dist, type Pt, polar, polylineLength, sub } from '../geom.ts';
import { leafShapes } from '../leaf.ts';
import type { ColorKey } from '../paint.ts';
import type { View } from '../petal.ts';
import { type Def, makeDef, type Scene, type Shape } from '../scene.ts';
import type { Ctx, Species, Variety } from '../species.ts';

/** 一个品种：瓣的本色、勾线、花心与分染的颜色。 */
interface Gui extends Variety {
	body: ColorKey;
	edge: ColorKey;
	/** 瓣根的分染与花心。 */
	core: ColorKey;
}

const kinds: readonly (Gui & { weight: number })[] = [
	{ label: '金桂', body: 'yellow', edge: 'yellow-edge', core: 'yellow-deep', weight: 0.46 },
	{
		label: '丹桂',
		body: 'vermilion',
		edge: 'vermilion-edge',
		core: 'vermilion-deep',
		weight: 0.26,
	},
	{ label: '银桂', body: 'white', edge: 'white-edge', core: 'yellow', weight: 0.28 },
];

/** 一团花里用到的三类形：正面的花、侧转的花、花苞。 */
interface Parts {
	face: Def[];
	turned: Def[];
	buds: Def[];
}

/**
 * 一朵小花：四片圆瓣在瓣根连成一圈（花冠筒很短），瓣根分染深一层，正中一点花心。
 * 侧转时瓣略向上拢，成一只小杯。
 */
function flowerDef(
	key: string,
	v: Gui,
	size: number,
	w: number,
	view: View,
	side: boolean,
	rng: Rng,
): Def {
	const spec: FlowerSpec = {
		rings: [
			{
				n: 4,
				form: {
					length: size,
					width: size * 1.02,
					widest: 0.6,
					fullness: 0.42,
					base: 0.3,
					tip: 'round',
					points: side ? 2 : 3,
				},
				lift: side ? 0.32 : 0.1,
				curl: side ? 0.3 : 0.05,
				cup: 0.25,
				r0: size * 0.06,
				jitter: 0.35,
				phase: rng.range(0, 0.5),
				colors: { body: v.body, edge: v.edge, tint: v.core },
				w,
				...(side ? {} : { tint: { region: 'root' as const, amount: 0.45, opacity: 0.7 } }),
			},
		],
		disk: { r: size * 0.17, z0: size * 0.2, color: v.core, edge: v.edge },
	};
	return makeDef(key, buildFlower(spec, view, rng).shapes);
}

/**
 * 小图里的花：一条四裂的闭合轮廓，里头一圈分染。小图看不清瓣与瓣的叠压，
 * 画成一个整形，体积只有大图那朵的零头。
 */
function glyphDef(key: string, v: Gui, size: number, w: number, rng: Rng): Def {
	const phase = rng.range(0, Math.PI / 2);
	const lobes: Pt[] = [];
	for (let i = 0; i < 4; i++) {
		const a = phase + (i * Math.PI) / 2;
		lobes.push(
			polar(a - Math.PI / 4, size * 0.5),
			polar(a - 0.46, size * 0.92),
			polar(a, size),
			polar(a + 0.46, size * 0.92),
		);
	}
	const core: Pt[] = [];
	for (let i = 0; i < 5; i++) core.push(polar(phase + (i * Math.PI * 2) / 5, size * 0.42));
	return makeDef(key, [
		{ path: blob(lobes), role: 'body', color: v.body, edge: v.edge, w },
		{ path: blob(core), role: 'tint', color: v.core, opacity: 0.8 },
	]);
}

/** 花苞：一粒小圆珠，顶上一道四裂的缝，托着绿色的小萼。轴朝上，花托在原点。 */
function budDef(key: string, v: Gui, size: number, w: number, tall: number): Def {
	const cy = -size * 0.62 * tall;
	const ball: Pt[] = [];
	for (let i = 0; i < 7; i++) {
		const a = (i / 7) * Math.PI * 2;
		ball.push([Math.cos(a) * size * 0.46, cy + Math.sin(a) * size * 0.5 * tall]);
	}
	const shapes: Shape[] = [
		{ path: blob(ball), role: 'body', color: v.body, edge: v.edge, w },
		{
			path: blob([
				[-size * 0.3, cy - size * 0.22 * tall],
				[0, cy - size * 0.55 * tall],
				[size * 0.3, cy - size * 0.22 * tall],
				[0, cy - size * 0.05],
			]),
			role: 'tint',
			color: v.core,
			opacity: 0.8,
		},
		{
			path: strokes([
				[
					[0, cy - size * 0.5 * tall],
					[size * 0.03, cy + size * 0.06],
				],
			]),
			role: 'vein',
			color: v.edge,
			w: w * 0.6,
		},
		{
			path: blob([
				[-size * 0.34, cy + size * 0.28 * tall],
				[0, cy + size * 0.55 * tall],
				[size * 0.34, cy + size * 0.28 * tall],
				[0, cy + size * 0.2 * tall],
			]),
			role: 'body',
			color: 'calyx-green',
			w,
		},
	];
	return makeDef(key, shapes);
}

/** 一套花：正面花、侧转的花（大图两种、小图一种）、花苞两种。 */
function parts(v: Gui, size: number, w: number, rng: Rng, lite = false): Parts {
	const bud = budDef('b0', v, size * 0.9, w, 1);
	if (lite) {
		const g = glyphDef('f0', v, size, w, rng);
		return { face: [g], turned: [g], buds: [bud] };
	}
	const f = (key: string, tilt: number, side: boolean) =>
		flowerDef(key, v, size, w, { tilt, turn: rng.range(0, 1.5) }, side, rng);
	return { face: [f('f0', 0.25, false)], turned: [f('t0', 1.1, true)], buds: [bud] };
}

/** 叶的复用元素，原点在叶的中央，half 是叶柄到中央的距离。 */
type LeafDef = Def & { half: number };

interface Leaves {
	face: LeafDef;
	/** 斜朝向观看者的叶：窄一些、短一些。 */
	slant: LeafDef;
	back: LeafDef;
}

/** 革质的长椭圆叶：两头渐尖，主脉粗而明，侧脉疏疏几对；有的品种叶缘带浅齿。 */
function leafDefs(size: number, w: number, rng: Rng, lite: boolean): Leaves {
	const form = {
		length: size,
		width: size * 0.36,
		widest: 0.46,
		fullness: 0.62,
		acumen: 0.2,
		stalk: size * 0.07,
		bend: 0.22,
		...(!lite && rng.chance(0.3) ? { serrate: { count: 12, depth: 0.04 } } : {}),
	};
	const make = (key: string, f: typeof form, back: boolean, veins = 0) => {
		const { shapes } = leafShapes(
			f,
			{ halfTint: !back, back, w, ...(veins ? { veins } : {}) },
			rng,
		);
		// 主脉（第一条叶脉）画得比侧脉重一档。
		const mid = shapes.findIndex((s) => s.role === 'vein');
		// 原点挪到叶的中央：外接圆小一半，靠近入画边的叶才放得下，收框时也量得准。
		const half = (f.length - (f.stalk ?? 0)) / 2;
		const moved = shapes.map((s, i) => ({
			...s,
			path: s.path.map(([x, y]): Pt => [x - half, y]),
			...(i === mid ? { w: w * 1.15 } : {}),
		}));
		return { ...makeDef(key, moved), half };
	};
	const face = make('lf', form, false, lite ? 0 : 3);
	return {
		face,
		// 小图里叶只有一种正面；大图里斜朝着看的人的叶窄一些，不画侧脉。
		slant: lite
			? face
			: make('ls', { ...form, length: size * 0.84, width: size * 0.3, bend: 0.1 }, false),
		back: make('lb', form, true),
	};
}

/**
 * 圆心 at、半径 r 的圆有没有越过入画的左边。收框时别的边都能靠整体缩小解决，
 * 入画这一边不行（缩放以入画点为中心），所以靠近入画端的叶与花要自己避开。
 */
const fits = (at: Pt, r: number): boolean => at[0] - r >= 0;

/** 枝上的一节：一对叶，叶腋里可以长一团花。 */
interface Node {
	p: Pt;
	/** 枝在这里的走向。 */
	dir: number;
	t: number;
	/** 叶与枝的夹角：大的一节叶舒展，小的一节叶斜朝着看的人。 */
	open: number;
	wide: boolean;
	scale: number;
	step: number;
	/** 这一侧被分枝占了，不长叶也不开花。 */
	taken: Set<1 | -1>;
	end: boolean;
}

/** 沿一根枝每隔 gap 取一节，宽节与窄节交替；梢头一节是初展的小叶。 */
function nodesOf(l: Limb, from: number, gap: number, rng: Rng): Node[] {
	const length = polylineLength(l.pts);
	const out: Node[] = [];
	let wide = rng.chance(0.6);
	for (let s = from * length; s < length * 0.9; s += gap * rng.range(0.9, 1.12)) {
		const t = s / length;
		const { p, dir } = l.at(t);
		out.push({
			p,
			dir: angleOf(dir),
			t,
			open: wide ? rng.range(1.05, 1.3) : rng.range(0.5, 0.7),
			wide,
			scale: (1 - t * 0.38) * rng.range(0.92, 1.06),
			step: l.step + t,
			taken: new Set(),
			end: false,
		});
		wide = !wide;
	}
	const end = l.at(1);
	out.push({
		p: end.p,
		dir: angleOf(end.dir),
		t: 1,
		open: rng.range(0.4, 0.6),
		wide: false,
		scale: 0.5,
		step: l.step + 1,
		taken: new Set(),
		end: true,
	});
	return out;
}

/**
 * 每个节上长出一对叶（一个元素，整对一起舒展）；枝梢的一对是新叶，颜色浅些。
 * 沿叶轴的左右镜像要用 flip 加半圈：flip 本身会把叶转向反面。
 */
function leaves(scene: Scene, nodes: readonly Node[], defs: Leaves, rng: Rng): void {
	for (const n of nodes) {
		const uses = ([-1, 1] as const)
			.map((side) => ({ side, scale: n.scale * rng.range(0.94, 1.06) }))
			.filter(({ side }) => !n.taken.has(side))
			.map(({ side, scale }) => {
				const def = n.end
					? defs.back
					: n.wide
						? rng.chance(0.15)
							? defs.back
							: defs.face
						: defs.slant;
				const rot = n.dir + side * n.open;
				return {
					def,
					at: add(n.p, polar(rot, def.half * scale)),
					rot: side > 0 ? rot + Math.PI : rot,
					scale,
					...(side > 0 ? { flip: true } : {}),
				};
			})
			.filter(({ def, at, scale }) => fits(at, def.r * scale * 1.05));
		if (uses.length > 0) scene.add({ kind: 'leaf', step: n.step, origin: n.p, z: 1, uses });
	}
}

interface TuftOptions {
	count: number;
	/** 花离叶腋的最远距离。 */
	reach: number;
	/** 花团向外张开的半角。 */
	spread: number;
	/** 花苞占的比例。 */
	buds: number;
	step: number;
	/** 细梗与花团中心的线宽。 */
	w: number;
	/** 花比平常大几成：画眼那一团开得更大。 */
	bloom?: number;
}

/**
 * 一团花：叶腋里伸出一束细梗，外圈六成、里圈四成地各托一朵花或一粒苞。
 * 一团是一个元素，整团一起开放；正面的花盖在最上，苞在最下。
 */
function tuft(scene: Scene, b: Parts, origin: Pt, dir: number, o: TuftOptions, rng: Rng): void {
	const outer = Math.max(1, Math.round(o.count * 0.62));
	const spots: { a: number; r: number }[] = [];
	for (let i = 0; i < o.count; i++) {
		const ring = i < outer;
		const n = ring ? outer : o.count - outer;
		const j = ring ? i : i - outer;
		const frac = n === 1 ? 0 : ((j + 0.5) / n) * 2 - 1;
		spots.push({
			a: dir + o.spread * (ring ? 1 : 0.55) * frac + rng.range(-0.12, 0.12),
			r:
				o.reach *
				(ring
					? rng.chance(0.2)
						? rng.range(1.3, 1.5)
						: rng.range(0.88, 1.1)
					: rng.range(0.42, 0.55)),
		});
	}
	const stalks: Pt[][] = [];
	const placed: { rank: number; at: Pt; def: Def; rot: number; scale: number; flip: boolean }[] =
		[];
	for (const { a, r } of spots) {
		const at = add(origin, polar(a, r));
		stalks.push([origin, at]);
		const asBud = rng.chance(o.buds);
		const face = !asBud && rng.chance(0.5);
		const def = rng.pick(asBud ? b.buds : face ? b.face : b.turned);
		placed.push({
			rank: asBud ? 0 : face ? 2 : 1,
			at,
			def,
			rot: face ? rng.range(-0.8, 0.8) : a + Math.PI / 2,
			scale: (asBud ? rng.range(0.85, 1.1) : rng.range(0.88, 1.08)) * (o.bloom ?? 1),
			flip: rng.chance(0.5),
		});
	}
	placed.sort((p, q) => p.rank - q.rank);
	scene.add({
		kind: 'flower',
		step: o.step,
		origin,
		z: 2,
		shapes: [{ path: strokes(stalks), role: 'vein', color: 'stem', w: o.w }],
		uses: placed
			.filter(({ at, def, scale }) => fits(at, def.r * scale * 1.05))
			.map(({ at, def, rot, scale, flip }) => ({ def, at, rot, scale, flip })),
	});
}

/** 一个着花的位置：哪一节、哪一侧的叶腋。 */
interface Site {
	n: Node;
	side: 1 | -1;
	p: Pt;
	dir: number;
}

interface DressOptions {
	focus: Pt;
	anchor: Pt;
	k: number;
	/** 最多几团花（画眼那一团算在内）。 */
	total: number;
	parts: Parts;
	/** 一团花的大小：画眼、其余、梢头。 */
	count: { focal: number; other: [number, number]; tip: [number, number] };
	reach: number;
	w: number;
}

/**
 * 在各节的叶腋里挑几处开花：离画眼最近的一处开最满的一团，其余的互相拉开距离，
 * 枝梢再各顶一小团。花团按离入画点的远近依次开放。
 */
function dress(scene: Scene, nodes: readonly Node[], o: DressOptions, rng: Rng): void {
	const { k } = o;
	const sites: Site[] = nodes.flatMap((n) =>
		n.end
			? []
			: ([-1, 1] as const)
					.filter((side) => !n.taken.has(side))
					.map((side) => ({
						n,
						side,
						dir: n.dir + side * n.open * 0.42,
						p: add(n.p, polar(n.dir + side * n.open * 0.42, 5 * k)),
					})),
	);
	const picked: { site: Site; kind: 'focal' | 'other' | 'tip' }[] = [];
	const focal = [...sites].sort((a, c) => dist(a.p, o.focus) - dist(c.p, o.focus))[0];
	if (focal) picked.push({ site: focal, kind: 'focal' });
	const order = sites.map((site) => ({ site, key: rng() })).sort((a, c) => a.key - c.key);
	for (const { site } of order) {
		if (picked.length >= o.total) break;
		if (picked.some((q) => dist(q.site.p, site.p) < o.reach * 1.7)) continue;
		picked.push({ site, kind: 'other' });
	}
	// 梢头只在主枝与随机的一两根分枝上顶一小团，免得处处是花。
	nodes
		.filter((n) => n.end)
		.forEach((n, i) => {
			if (i === 0 || rng.chance(0.45))
				picked.push({ site: { n, side: 1, p: n.p, dir: n.dir }, kind: 'tip' });
		});
	picked.sort((a, c) => dist(a.site.p, o.anchor) - dist(c.site.p, o.anchor));
	picked.forEach(({ site, kind }, i) => {
		const [lo, hi] = kind === 'tip' ? o.count.tip : o.count.other;
		tuft(
			scene,
			o.parts,
			site.p,
			site.dir,
			{
				count: kind === 'focal' ? o.count.focal : rng.int(lo, hi),
				reach: o.reach * (kind === 'focal' ? 1.2 : kind === 'tip' ? 0.78 : 1),
				spread: kind === 'tip' ? 1.25 : kind === 'focal' ? 1.1 : 0.9,
				buds: kind === 'focal' ? 0.15 : kind === 'tip' ? 0.5 : 0.3,
				step: 100 + i,
				w: o.w,
				...(kind === 'focal' ? { bloom: 1.2 } : {}),
			},
			rng,
		);
	});
}

/** 各比例下入画点的高度与老枝梢头的落点（按画框的比例）。 */
const frame = {
	wide: {
		y: [0.62, 0.8],
		to: [
			[0.7, 0.86],
			[0.18, 0.36],
		],
	},
	square: {
		y: [0.66, 0.84],
		to: [
			[0.7, 0.84],
			[0.2, 0.36],
		],
	},
	tall: {
		y: [0.78, 0.92],
		to: [
			[0.6, 0.78],
			[0.1, 0.26],
		],
	},
} as const;

/** 桂枝直而稳，只在节处微微一折。 */
const gentle = { chance: 0.3, angle: deg(14) };

function spray(ctx: Ctx, v: Gui): Pt {
	const { scene, rng, W, H } = ctx;
	const m = Math.min(W, H);
	const k = Math.sqrt(W * H) / 400;
	const f = frame[ctx.aspect];
	const anchor: Pt = [0, H * rng.range(f.y[0], f.y[1])];
	const target: Pt = [W * rng.range(f.to[0][0], f.to[0][1]), H * rng.range(f.to[1][0], f.to[1][1])];
	const a0 = angleOf(sub(target, anchor)) + rng.range(-0.08, 0.08);
	const length = dist(anchor, target);
	const w0 = m * rng.range(0.024, 0.03);

	const trunkPts = walk(
		anchor,
		a0,
		length,
		{ segs: 7, wobble: 0.06, kink: gentle, pull: { angle: a0, k: 0.4, target } },
		rng,
	);
	const trunk = limb(trunkPts, widths(trunkPts, w0, 2 * k, 0.08), 0);
	const limbs: Limb[] = [trunk];
	const trunkNodes = nodesOf(trunk, 0.28, 62 * k, rng);
	const nodes: Node[] = [...trunkNodes];

	// 分枝从节上长出，占了那一侧的叶腋。
	const stems = trunkNodes.filter((n) => !n.end);
	const forks = Math.min(stems.length, rng.int(2, 3));
	const chosen = stems
		.map((n) => ({ n, key: rng() }))
		.sort((a, c) => a.key - c.key)
		.slice(0, forks)
		.map(({ n }) => n)
		.sort((a, c) => a.t - c.t);
	let side: 1 | -1 = rng.sign();
	for (const n of chosen) {
		const a = sideAngle(trunk, n.t, side, deg(rng.range(32, 46)));
		const pts = walk(
			sprout(trunk, n.t),
			a,
			length * rng.range(0.28, 0.4),
			{ segs: 4, wobble: 0.06, kink: gentle, pull: { angle: a, k: 0.3 } },
			rng,
		);
		const child = limb(pts, widths(pts, Math.max(trunk.at(n.t).w * 0.68, 4 * k), 1.6 * k), 1 + n.t);
		limbs.push(child);
		n.taken.add(side);
		nodes.push(...nodesOf(child, 0.34, 54 * k, rng));
		side = -side as 1 | -1;
	}
	const mossSize = Math.max(1.2, w0 * 0.05);
	limbs.forEach((l, i) => {
		drawLimb(scene, l, {
			color: 'bark',
			tension: 0.5,
			flatStart: i === 0,
			w: 1.6,
			entry: { W, H },
			...(i === 0
				? { extra: [mossShape(moss(trunk, rng.int(3, 5), mossSize, rng), mossSize)] }
				: {}),
		});
	});
	leaves(scene, nodes, leafDefs(60 * k, 0.9, rng.fork('leaves'), false), rng.fork('leaf-at'));
	const focus: Pt = [W * rng.range(0.4, 0.52), H * rng.range(0.34, 0.46)];
	dress(
		scene,
		nodes,
		{
			focus,
			anchor,
			k,
			total: rng.int(5, 6),
			parts: parts(v, 9.6 * k, 0.7, rng.fork('flowers')),
			count: { focal: 13, other: [4, 6], tip: [3, 4] },
			reach: 23 * k,
			w: 0.7,
		},
		rng.fork('dress'),
	);
	return anchor;
}

function sprig(ctx: Ctx, v: Gui): Pt {
	const { scene, rng } = ctx;
	const anchor: Pt = [0, 120 * rng.range(0.7, 0.8)];
	const a0 = deg(rng.range(-40, -28));
	const pts = walk(
		anchor,
		a0,
		98,
		{ segs: 4, wobble: 0.05, kink: gentle, pull: { angle: a0, k: 0.4 } },
		rng,
	);
	const main = limb(pts, widths(pts, 4.2, 1.3, 0.06), 0);
	drawLimb(scene, main, {
		color: 'bark',
		tension: 0.5,
		flatStart: true,
		w: 1.5,
		entry: { W: 120, H: 120 },
		extra: [mossShape(moss(main, 3, 1.3, rng), 1.3)],
	});
	const nodes = nodesOf(main, 0.3, 42, rng);
	leaves(scene, nodes, leafDefs(44, 0.95, rng.fork('leaves'), true), rng.fork('leaf-at'));
	dress(
		scene,
		nodes,
		{
			focus: [60, 40],
			anchor,
			k: 0.3,
			total: 2,
			parts: parts(v, 5.4, 0.9, rng.fork('flowers'), true),
			count: { focal: 6, other: [3, 4], tip: [3, 3] },
			reach: 11,
			w: 0.9,
		},
		rng.fork('dress'),
	);
	return anchor;
}

/** 单朵：三朵小花拢成一束，下面一点汇到枝上；线相对粗，小图里只留一圈瓣与花心。 */
function bloom(ctx: Ctx, v: Gui): Pt {
	const { scene, rng } = ctx;
	const face = parts(v, 8, 1, rng.fork('flowers'), true).face[0] as Def;
	const root: Pt = [16, 28];
	const spots: { at: Pt; scale: number }[] = [
		{ at: [16 + rng.range(-1, 1), 18], scale: 1 },
		{ at: [8.4 + rng.range(-1, 1), 11.4], scale: 0.72 },
		{ at: [23.6 + rng.range(-1, 1), 12 + rng.range(-1, 1)], scale: 0.7 },
	];
	scene.add({
		kind: 'flower',
		step: 0,
		origin: [16, 16],
		z: 0,
		shapes: [
			{
				path: strokes(spots.map(({ at }) => [root, at])),
				role: 'vein',
				color: 'stem',
				w: 1.1,
			},
		],
		uses: [...spots].reverse().map(({ at, scale }) => ({
			def: face,
			at,
			rot: rng.range(-0.8, 0.8),
			scale,
			flip: rng.chance(0.5),
		})),
	});
	return root;
}

export const gui: Species<Gui> = {
	variety(rng) {
		let x = rng();
		let picked = kinds[0] as (typeof kinds)[number];
		for (const kind of kinds) {
			x -= kind.weight;
			if (x < 0) {
				picked = kind;
				break;
			}
		}
		return { label: picked.label, body: picked.body, edge: picked.edge, core: picked.core };
	},
	spray,
	sprig,
	bloom,
};
