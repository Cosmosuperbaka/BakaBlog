/**
 * 一月 · 梅。枝硬而折，老干苍劲带苔点，新条直出；花疏，五瓣圆瓣，开花时无叶。
 * 花萼紧贴瓣下，红梅、白梅是红褐萼，绿萼梅是绿萼；花心是一簇长花丝托着金色花药。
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
import { add, angleOf, blob, deg, dist, norm, type Pt, perp, polar, sub, taper } from '../geom.ts';
import { type ColorKey, type Hue, hueKey } from '../paint.ts';
import type { View } from '../petal.ts';
import type { Def, Scene, Shape } from '../scene.ts';
import type { Ctx, Species, Variety } from '../species.ts';

interface Mei extends Variety {
	hue: Hue;
	calyx: ColorKey;
}

const kinds: readonly (Mei & { weight: number })[] = [
	{ label: '红梅', hue: 'crimson', calyx: 'calyx', weight: 0.36 },
	{ label: '白梅', hue: 'white', calyx: 'calyx', weight: 0.26 },
	{ label: '宫粉', hue: 'pink', calyx: 'calyx', weight: 0.22 },
	{ label: '绿萼', hue: 'white', calyx: 'calyx-green', weight: 0.16 },
];

/** size 是花瓣长；w 是勾线的宽；stamens 是花丝数，小图要少画几根。 */
function flowerSpec(v: Mei, size: number, w: number, stamens: number): FlowerSpec {
	return {
		rings: [
			{
				n: 5,
				form: { length: size * 0.45, width: size * 0.45, widest: 0.5, fullness: 0.55, base: 0.4 },
				lift: -0.2,
				r0: size * 0.12,
				phase: 0.5,
				jitter: 0.2,
				colors: { body: v.calyx },
				w,
			},
			{
				n: 5,
				form: { length: size, width: size * 1.02, widest: 0.62, fullness: 0.5, base: 0.32 },
				lift: 0.2,
				cup: 0.25,
				r0: size * 0.14,
				jitter: 0.4,
				colors: {
					body: v.hue,
					edge: hueKey(v.hue, 'edge'),
					tint: hueKey(v.hue, 'deep'),
				},
				tint: { region: 'root', amount: 0.42 },
				w,
			},
		],
		stamens: {
			count: stamens,
			length: size * 0.66,
			lift: 0.85,
			r0: size * 0.08,
			filament: v.hue === 'white' ? 'white-edge' : 'filament',
			anther: 'gold',
			dot: Math.max(1.1, size * 0.1),
			w: Math.max(0.35, size * 0.032),
		},
	};
}

/** 花苞：瓣几乎合拢成一粒圆珠，萼托在下面。open 从 0（紧闭）到 1（将开）。 */
function budSpec(v: Mei, size: number, w: number, open: number): FlowerSpec {
	return {
		rings: [
			{
				n: 5,
				form: { length: size * 0.42, width: size * 0.42, widest: 0.5, fullness: 0.55, base: 0.4 },
				lift: 0.55 - open * 0.3,
				r0: size * 0.1,
				phase: 0.5,
				jitter: 0.2,
				colors: { body: v.calyx },
				w,
			},
			{
				n: 5,
				form: { length: size * 0.72, width: size * 0.82, widest: 0.6, fullness: 0.5, base: 0.4 },
				lift: 1.35 - open * 0.55,
				curl: 0.5 - open * 0.3,
				r0: size * 0.1,
				jitter: 0.3,
				colors: { body: v.hue, edge: hueKey(v.hue, 'edge'), tint: hueKey(v.hue, 'deep') },
				tint: { region: 'root', amount: 0.5 },
				w,
			},
		],
	};
}

/** 含苞的一粒：圆珠一样的瓣团，一道瓣缝，底下托着三片萼。轴朝上（-y），花托在原点。 */
function pearl(v: Mei, size: number, w: number): Shape[] {
	const r = size * 0.4;
	const ball: Pt[] = [];
	for (let i = 0; i < 8; i++) {
		const a = (i / 8) * Math.PI * 2;
		const s = Math.sin(a);
		ball.push([Math.cos(a) * r * 0.94, -r * 1.05 + s * r * (s < 0 ? 1.1 : 0.98)]);
	}
	const shapes: Shape[] = [
		{ path: blob(ball), role: 'body', color: v.hue, edge: hueKey(v.hue, 'edge'), w },
		{
			path: blob([
				[-r * 0.7, -r * 0.5],
				[0, -r * 0.05],
				[r * 0.7, -r * 0.5],
				[0, -r * 0.75],
			]),
			role: 'tint',
			color: hueKey(v.hue, 'deep'),
		},
		{
			path: strokes([
				[
					[-r * 0.55, -r * 0.35],
					[-r * 0.2, -r * 1.35],
					[r * 0.35, -r * 1.95],
				],
			]),
			role: 'vein',
			color: hueKey(v.hue, 'edge'),
			w: w * 0.6,
		},
	];
	for (const x of [-0.55, 0.55, 0]) {
		shapes.push({
			path: blob([
				[x * r - r * 0.34, r * 0.05],
				[x * r * 1.25, -r * 0.62],
				[x * r + r * 0.34, r * 0.05],
				[x * r * 0.6, r * 0.3],
			]),
			role: 'body',
			color: v.calyx,
			w,
		});
	}
	return shapes;
}

function def(key: string, spec: FlowerSpec, view: View, rng: Rng): Def {
	const built = buildFlower(spec, view, rng);
	return { key, shapes: built.shapes, r: built.r };
}

/** 能开花的位置：p 是花托，out 是花朝的方向，tip 表示枝梢（多半放花苞）。 */
interface Site {
	p: Pt;
	out: number;
	tip: boolean;
	step: number;
}

/** 短刺一样的小枝：梅枝的「钉」。返回它们的形，以及梢头可以着花的位置。 */
function spurs(
	l: Limb,
	count: number,
	scale: number,
	rng: Rng,
): { shapes: Shape[]; sites: Site[] } {
	const shapes: Shape[] = [];
	const sites: Site[] = [];
	for (let i = 0; i < count; i++) {
		const t = rng.range(0.12, 0.9);
		const { p, dir, w } = l.at(t);
		const side = rng.sign();
		const a = angleOf(dir) + side * deg(rng.range(40, 75));
		const n = polar(a, 1);
		const length = rng.range(4, 10) * scale;
		const start = add(p, polar(a, -w * 0.3));
		const spine: Pt[] = [
			start,
			add(start, polar(a, length * 0.5 + w * 0.3)),
			add(start, polar(a, length + w * 0.3)),
		];
		shapes.push({
			path: taper(
				spine,
				[Math.min(w * 0.5, 2.6 * scale), Math.min(w * 0.3, 1.4 * scale), 0.5 * scale],
				{ tip: 0.6 },
			),
			role: 'body',
			color: 'bark',
		});
		sites.push({ p: add(spine[2] as Pt, n), out: a, tip: true, step: l.step + t });
	}
	return { shapes, sites };
}

/** 沿枝每隔一段取一个着花的位置，交替落在枝的两侧，花托贴着枝。 */
function alongSites(l: Limb, gap: number, from: number, r: number, rng: Rng): Site[] {
	const sites: Site[] = [];
	let length = 0;
	for (let i = 1; i < l.pts.length; i++) length += dist(l.pts[i - 1] as Pt, l.pts[i] as Pt);
	let side = rng.sign();
	for (
		let s = from * length + rng.range(0, gap);
		s < length * 0.97;
		s += gap * rng.range(0.7, 1.3)
	) {
		const t = s / length;
		const { p, dir, w } = l.at(t);
		const normal = perp(dir);
		const up = norm(add(polar(angleOf(normal), side), [0, -0.7]));
		sites.push({
			p: add(p, polar(angleOf(normal), side * (w * 0.5 + r * 0.25))),
			out: angleOf(up),
			tip: false,
			step: l.step + t,
		});
		side = -side as 1 | -1;
	}
	const end = l.at(1);
	sites.push({
		p: add(end.p, polar(angleOf(end.dir), r * 0.3)),
		out: angleOf(end.dir),
		tip: true,
		step: l.step + 1,
	});
	return sites;
}

interface Blooms {
	front: Def;
	turned: Def[];
	buds: Def[];
}

/**
 * 在候选位置上着花：先把最大的一朵正面花放在离画眼最近的位置，其余按随机顺序开花或结苞，
 * 互相不叠成一团。花按离入画点的远近依次开放。
 */
function blossom(
	scene: Scene,
	sites: Site[],
	b: Blooms,
	o: { focus: Pt; open: number; buds: number; r: number; anchor: Pt },
	rng: Rng,
): void {
	const placed: { p: Pt; r: number }[] = [];
	const free = (p: Pt, r: number) => placed.every((q) => dist(p, q.p) > (q.r + r) * 0.82);
	const picks: { site: Site; def: Def; scale: number; front: boolean }[] = [];
	const focal = [...sites].sort((a, c) => dist(a.p, o.focus) - dist(c.p, o.focus))[0];
	if (focal) {
		picks.push({ site: focal, def: b.front, scale: 1, front: true });
		placed.push({ p: focal.p, r: b.front.r });
	}
	let open = 1;
	let buds = 0;
	const order = sites.map((site) => ({ site, key: rng() })).sort((a, c) => a.key - c.key);
	for (const { site } of order) {
		const wantBud = site.tip ? rng.chance(0.7) : rng.chance(0.4);
		const asBud = (wantBud && buds < o.buds) || open >= o.open;
		if (asBud && buds >= o.buds) continue;
		const def = asBud
			? rng.pick(b.buds)
			: b.turned.length === 0 || rng.chance(0.3)
				? b.front
				: rng.pick(b.turned);
		const scale = asBud ? rng.range(0.75, 1.05) : rng.range(0.78, 0.95);
		const r = def.r * scale;
		if (!free(site.p, r)) continue;
		placed.push({ p: site.p, r });
		picks.push({ site, def, scale, front: def === b.front });
		if (asBud) buds++;
		else open++;
	}
	picks.sort((a, c) => dist(a.site.p, o.anchor) - dist(c.site.p, o.anchor));
	picks.forEach(({ site, def, scale, front }, i) => {
		scene.add({
			kind: def === b.front || b.turned.includes(def) ? 'flower' : 'bud',
			step: 100 + i,
			origin: site.p,
			z: 2,
			use: {
				def,
				at: site.p,
				rot: front ? rng.range(-0.6, 0.6) : site.out + Math.PI / 2,
				scale,
				flip: rng.chance(0.5),
			},
		});
	});
}

/** 一套花：正面的大花、侧转的花、花苞。lite 给小枝用，只要正面的花与圆苞，体积小一半。 */
function blooms(v: Mei, size: number, w: number, stamens: number, rng: Rng, lite = false): Blooms {
	const front = def('f0', flowerSpec(v, size * 1.1, w, stamens), { tilt: 0.18, turn: 0 }, rng);
	const pearlBud: Def = { key: 'b0', shapes: pearl(v, size, w), r: size * 0.9 };
	if (lite) return { front, turned: [], buds: [pearlBud] };
	const turned = def('f1', flowerSpec(v, size, w, stamens), { tilt: 0.95, turn: 0 }, rng);
	return {
		front,
		turned: [
			turned,
			def('f3', flowerSpec(v, size * 0.95, w, stamens), { tilt: 2.45, turn: 0 }, rng),
		],
		buds: [pearlBud, def('b1', budSpec(v, size, w, 0.6), { tilt: 1.3, turn: 0 }, rng)],
	};
}

/** 各比例下入画点的高度与老干梢头的落点（按画框的比例）。 */
const frame = {
	wide: {
		y: [0.66, 0.82],
		to: [
			[0.6, 0.72],
			[0.22, 0.38],
		],
	},
	square: {
		y: [0.7, 0.86],
		to: [
			[0.55, 0.68],
			[0.2, 0.34],
		],
	},
	tall: {
		y: [0.82, 0.92],
		to: [
			[0.5, 0.64],
			[0.2, 0.32],
		],
	},
} as const;

function spray(ctx: Ctx, v: Mei): Pt {
	const { scene, rng, W, H } = ctx;
	const m = Math.min(W, H);
	const f = frame[ctx.aspect];
	const anchor: Pt = [0, H * rng.range(f.y[0], f.y[1])];
	const target: Pt = [W * rng.range(f.to[0][0], f.to[0][1]), H * rng.range(f.to[1][0], f.to[1][1])];
	const a0 = angleOf(sub(target, anchor)) + rng.range(-0.15, 0.15);
	const length = dist(anchor, target) * 1.12;
	const w0 = m * rng.range(0.07, 0.085);
	const k = m / 400;

	// 老干：几段硬折，梢头收细。
	const trunkPts = walk(
		anchor,
		a0,
		length,
		{
			segs: 5,
			wobble: 0.1,
			kink: { chance: 0.85, angle: deg(34) },
			pull: { angle: a0, k: 0.35, target },
		},
		rng,
	);
	const trunk = limb(trunkPts, widths(trunkPts, w0, 1.2 * k, 0.16), 0);
	const limbs: Limb[] = [trunk];
	const extras = new Map<Limb, Shape[]>();

	// 分枝：从老干的节上分出，方向与老干错开，也带折角。
	const forks = rng.int(2, 3);
	for (let i = 0; i < forks; i++) {
		const t = rng.range(0.28, 0.72);
		const side = i % 2 === 0 ? -1 : 1;
		const a = sideAngle(trunk, t, side, deg(rng.range(30, 55)));
		const pts = walk(
			sprout(trunk, t),
			a,
			length * rng.range(0.32, 0.55),
			{ segs: 3, wobble: 0.12, kink: { chance: 0.7, angle: deg(30) }, pull: { angle: a, k: 0.3 } },
			rng,
		);
		const child = limb(pts, widths(pts, trunk.at(t).w * 0.5, 0.9 * k, 0.12), 1 + t);
		limbs.push(child);
		// 分枝上再出一根短梢。
		if (rng.chance(0.75)) {
			const t2 = rng.range(0.35, 0.75);
			const a2 = sideAngle(child, t2, rng.sign(), deg(rng.range(35, 65)));
			const pts2 = walk(
				sprout(child, t2),
				a2,
				length * rng.range(0.12, 0.22),
				{ segs: 2, wobble: 0.15, kink: { chance: 0.5, angle: deg(25) } },
				rng,
			);
			limbs.push(limb(pts2, widths(pts2, child.at(t2).w * 0.55, 0.7 * k), 2 + t2));
		}
	}
	// 新条：一根几乎笔直的长条斜出，梅的标志。
	{
		const t = rng.range(0.45, 0.7);
		const a = deg(ctx.aspect === 'wide' ? rng.range(-55, -32) : rng.range(-88, -66));
		const reach = {
			wide: m * rng.range(0.24, 0.34),
			square: m * rng.range(0.32, 0.45),
			tall: H * rng.range(0.3, 0.42),
		}[ctx.aspect];
		const pts = walk(sprout(trunk, t), a, reach, { segs: 3, wobble: 0.03 }, rng);
		limbs.push(limb(pts, widths(pts, Math.min(trunk.at(t).w * 0.4, 3.4 * k), 0.6 * k, 0), 1.5 + t));
	}

	const sites: Site[] = [];
	const r = 17 * k;
	for (const l of limbs) {
		const spur = spurs(l, l === trunk ? rng.int(1, 3) : rng.int(1, 2), k, rng);
		extras.set(l, spur.shapes);
		sites.push(...spur.sites);
		sites.push(...alongSites(l, 40 * k, l === trunk ? 0.55 : 0.2, r, rng));
	}
	const mossSize = Math.max(1.4, w0 * 0.08);
	extras.get(trunk)?.push(mossShape(moss(trunk, rng.int(9, 14), mossSize, rng), mossSize));
	for (const l of limbs.slice(1, 3))
		extras.get(l)?.push(mossShape(moss(l, rng.int(2, 4), mossSize * 0.8, rng), mossSize * 0.8));

	limbs.forEach((l, i) => {
		drawLimb(scene, l, {
			color: 'bark',
			tension: 0.6,
			flatStart: i === 0,
			extra: extras.get(l) ?? [],
			w: 1.6,
			entry: { W, H },
		});
	});

	const b = blooms(v, 15 * k, 0.8, 18, rng.fork('blooms'));
	const focus: Pt = [W * rng.range(0.38, 0.55), H * rng.range(0.3, 0.45)];
	blossom(scene, sites, b, { focus, open: rng.int(5, 8), buds: rng.int(5, 8), r, anchor }, rng);
	return anchor;
}

function sprig(ctx: Ctx, v: Mei): Pt {
	const { scene, rng } = ctx;
	const anchor: Pt = [0, 120 * rng.range(0.7, 0.8)];
	const a0 = deg(rng.range(-42, -28));
	const pts = walk(
		anchor,
		a0,
		100,
		{ segs: 3, wobble: 0.08, kink: { chance: 0.8, angle: deg(24) }, pull: { angle: a0, k: 0.4 } },
		rng,
	);
	const main = limb(pts, widths(pts, 6, 1, 0.15), 0);
	const t = rng.range(0.4, 0.6);
	const a = sideAngle(main, t, -1, deg(rng.range(35, 55)));
	const twigPts = walk(sprout(main, t), a, rng.range(26, 36), { segs: 2, wobble: 0.1 }, rng);
	const twig = limb(twigPts, widths(twigPts, 2.4, 0.8), 1 + t);
	drawLimb(scene, main, {
		color: 'bark',
		tension: 0.6,
		flatStart: true,
		w: 1.5,
		entry: { W: 120, H: 120 },
		extra: [mossShape(moss(main, 4, 1.6, rng), 1.6)],
	});
	drawLimb(scene, twig, { color: 'bark', tension: 0.6, w: 1.3 });
	const b = blooms(v, 13, 0.9, 10, rng.fork('blooms'), true);
	const sites: Site[] = [
		...alongSites(main, 30, 0.35, 14, rng),
		...alongSites(twig, 30, 0.3, 14, rng),
	];
	blossom(scene, sites, b, { focus: [60, 50], open: 2, buds: 2, r: 14, anchor }, rng);
	return anchor;
}

/** 单朵：五瓣、一圈花心的深色、几根花蕊，不画萼与分染，线相对粗。 */
function bloom(ctx: Ctx, v: Mei): Pt {
	const size = 12.5;
	const spec: FlowerSpec = {
		rings: [
			{
				n: 5,
				form: {
					length: size,
					width: size * 1.02,
					widest: 0.62,
					fullness: 0.5,
					base: 0.32,
					points: 2,
				},
				lift: 0.15,
				r0: size * 0.12,
				jitter: 0.3,
				colors: { body: v.hue, edge: hueKey(v.hue, 'edge') },
				w: 1,
			},
		],
		disk: { r: size * 0.3, z0: size * 0.3, color: hueKey(v.hue, 'deep') },
		stamens: {
			count: 7,
			length: size * 0.55,
			lift: 0.9,
			z0: size * 0.3,
			filament: v.hue === 'white' ? 'white-edge' : 'filament',
			anther: 'gold',
			dot: 1.8,
			w: 0.5,
		},
	};
	const built = buildFlower(spec, { tilt: 0.12, turn: 0 }, ctx.rng);
	ctx.scene.add({
		kind: 'flower',
		step: 0,
		origin: [16, 16],
		z: 0,
		use: {
			def: { key: 'f', shapes: built.shapes, r: built.r },
			at: [16, 16],
			rot: ctx.rng.range(-0.6, 0.6),
		},
	});
	return [16, 16];
}

export const mei: Species<Mei> = {
	variety(rng) {
		let x = rng();
		for (const kind of kinds) {
			x -= kind.weight;
			if (x < 0) return { label: kind.label, hue: kind.hue, calyx: kind.calyx };
		}
		return { label: '红梅', hue: 'crimson', calyx: 'calyx' };
	},
	spray,
	sprig,
	bloom,
};
