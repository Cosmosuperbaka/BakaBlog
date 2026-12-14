/**
 * 十一月 · 山茶。常绿木本，枝粗而光滑、弯得缓；叶互生，厚而光亮，宽椭圆形、缘有细齿，
 * 枝梢一簇叶托着花；花端正，单瓣的五六片宽瓣围着一大簇金黄的花蕊，重瓣的瓣层层覆瓦似的叠起；
 * 花苞卵形，外面裹着数层绿色的鳞片。
 */

import type { Rng } from '../../seed.ts';
import { alongSites, type Blooms, blossom, type Site } from '../blossom.ts';
import { drawLimb, type Limb, limb, sideAngle, sprout, walk, widths } from '../branch.ts';
import { buildFlower, type FlowerSpec, type Ring } from '../flower.ts';
import { add, angleOf, blob, deg, dist, type Pt, polar, sub } from '../geom.ts';
import { leafShapes } from '../leaf.ts';
import { type ColorKey, type Hue, hueKey } from '../paint.ts';
import type { View } from '../petal.ts';
import { type Def, makeDef, type Shape } from '../scene.ts';
import type { Ctx, Species, Variety } from '../species.ts';

type Form = 'single' | 'semi' | 'double';

/** 一个品种：花的色系与花型。花型决定里面是一簇花蕊，还是一层层的瓣。 */
interface Shancha extends Variety {
	hue: Hue;
	form: Form;
}

const kinds: readonly {
	label: string;
	hue: Hue;
	weight: number;
	/** 单瓣、半重瓣的概率，余下是重瓣。 */
	single: number;
	semi: number;
}[] = [
	{ label: '红山茶', hue: 'crimson', weight: 0.34, single: 0.3, semi: 0.25 },
	{ label: '粉山茶', hue: 'pink', weight: 0.28, single: 0.25, semi: 0.25 },
	{ label: '白山茶', hue: 'white', weight: 0.22, single: 0.35, semi: 0.2 },
	{ label: '朱砂茶', hue: 'vermilion', weight: 0.16, single: 0.3, semi: 0.3 },
];

const formName: Record<Form, string> = { single: '', semi: '半重瓣', double: '重瓣' };

/**
 * 一朵花的各圈。size 是外圈瓣长，w 是勾线宽。
 * level 0 是小图与侧花用的简化版，1 是小枝用的，2 是大图里的整套。
 */
function flowerSpec(v: Shancha, size: number, w: number, level: 0 | 1 | 2): FlowerSpec {
	const edge = hueKey(v.hue, 'edge');
	const deep = hueKey(v.hue, 'deep');
	const inner: ColorKey = v.hue === 'white' ? 'white-deep' : deep;
	const petal = (
		n: number,
		k: number,
		o: Pick<Ring, 'lift' | 'curl' | 'r0' | 'z0' | 'phase'>,
		body: ColorKey,
		root: number,
	): Ring => ({
		n,
		form: {
			length: size * k,
			width: size * k * 0.98,
			widest: 0.6,
			fullness: 0.46,
			base: 0.34,
			tip: 'round',
			points: 3,
		},
		cup: 0.32,
		jitter: 0.35,
		colors: { body, edge, tint: deep },
		...(root > 0 && level > 0
			? { tint: { region: 'root' as const, amount: root, opacity: 0.7 } }
			: {}),
		w,
		...o,
	});
	if (v.form === 'single') {
		const rings = [petal(5, 1, { lift: 0.1, r0: size * 0.1 }, v.hue, 0.4)];
		if (level > 0)
			rings.push(
				petal(level > 1 ? 2 : 1, 0.82, { lift: 0.26, r0: size * 0.08, phase: 0.5 }, v.hue, 0.3),
			);
		return {
			rings,
			stamens: {
				count: level === 0 ? 12 : level === 1 ? 18 : 28,
				length: size * 0.48,
				lift: 1,
				r0: size * 0.1,
				z0: size * 0.04,
				filament: 'filament',
				anther: 'gold',
				dot: Math.max(1.5, size * 0.12),
				w: Math.max(0.3, size * 0.022),
			},
			disk: { r: size * 0.3, z0: size * 0.02, color: 'yellow' },
		};
	}
	// 重瓣：瓣越往里越短越直，层层覆着，没有花蕊。半重瓣：两圈瓣，中间还留着一小簇花蕊。
	const rings: Ring[] = [
		petal(5, 1, { lift: 0.1, r0: size * 0.1 }, v.hue, 0.4),
		petal(5, 0.84, { lift: 0.3, r0: size * 0.08, phase: 0.5 }, v.hue, 0.36),
	];
	if (v.form === 'double') {
		if (level > 0) {
			rings.push(
				petal(4, 0.64, { lift: 0.6, r0: size * 0.06, phase: 0.2, z0: size * 0.04 }, v.hue, 0),
				petal(3, 0.4, { lift: 1, r0: size * 0.03, phase: 0.6, z0: size * 0.09 }, inner, 0),
			);
		}
		return { rings };
	}
	return {
		rings: rings.slice(0, level > 0 ? 2 : 1),
		stamens: {
			count: level === 0 ? 6 : 12,
			length: size * 0.3,
			lift: 1.2,
			r0: size * 0.04,
			z0: size * 0.08,
			filament: 'filament',
			anther: 'gold',
			dot: Math.max(1.2, size * 0.075),
			w: Math.max(0.3, size * 0.02),
		},
	};
}

function flowerDef(
	key: string,
	v: Shancha,
	size: number,
	w: number,
	view: View,
	level: 0 | 1 | 2,
	rng: Rng,
): Def {
	const built = buildFlower(flowerSpec(v, size, w, level), view, rng);
	return { key, shapes: built.shapes, r: built.r };
}

/**
 * 花苞：卵形，顶上露一点花色，外面裹着两层绿色的鳞片，像一粒小松果。轴朝上（-y），花托在原点。
 * open 的苞鳞松开，露出的花色多些。
 */
function budDef(key: string, v: Shancha, r: number, w: number, open: boolean): Def {
	const hue = v.hue;
	const egg: Pt[] = [];
	for (let i = 0; i < 8; i++) {
		const a = (i / 8) * Math.PI * 2;
		const s = Math.sin(a);
		// 下圆上尖的卵：上半截收窄。
		egg.push([
			Math.cos(a) * r * (s < 0 ? 0.82 + 0.18 * (1 + s) : 0.9),
			-r * 1.05 + s * r * (s < 0 ? 1.18 : 0.98),
		]);
	}
	const shapes: Shape[] = [
		{ path: blob(egg), role: 'body', color: hue, edge: hueKey(hue, 'edge'), w },
		{
			path: blob([
				[-r * 0.5, -r * (open ? 1.25 : 1.6)],
				[0, -r * (open ? 0.7 : 1.1)],
				[r * 0.5, -r * (open ? 1.25 : 1.6)],
				[0, -r * 2.05],
			]),
			role: 'tint',
			color: hueKey(hue, 'deep'),
			opacity: 0.8,
		},
	];
	// 鳞片：下排三片宽的、上排两片尖的，一片压着一片；松开时上排向两侧岔开。
	const scale = (x: number, base: number, top: number, half: number, lean: number): Shape => ({
		path: blob(
			[
				[x * r - half * r, -r * base],
				[x * r - half * r * 0.9 + lean * r * 0.3, -r * (base + (top - base) * 0.6)],
				[x * r + lean * r, -r * top],
				[x * r + half * r * 0.9 + lean * r * 0.3, -r * (base + (top - base) * 0.6)],
				[x * r + half * r, -r * base],
				[x * r, -r * (base - 0.18)],
			],
			0.6,
		),
		role: 'body',
		color: 'calyx-green',
		edge: 'leaf-edge',
		w,
	});
	const low = open ? 1.05 : 1.3;
	shapes.push(scale(-0.58, 0.02, low - 0.15, 0.4, -0.08), scale(0.58, 0.02, low - 0.15, 0.4, 0.08));
	shapes.push(scale(0, 0.0, low, 0.46, 0));
	const high = open ? 1.7 : 1.6;
	if (!open) shapes.push(scale(0, 0.9, high, 0.26, 0.02));
	else shapes.push(scale(-0.3, 0.9, high, 0.26, -0.28), scale(0.3, 0.9, high, 0.26, 0.28));
	return makeDef(key, shapes);
}

/** 一套花：正面的、侧转的，两种苞。lite 给小枝用，少一朵侧花。 */
function blooms(v: Shancha, size: number, w: number, rng: Rng, lite = false): Blooms {
	// 白花衬在浅色纸上容易淡掉，勾线粗一些。
	const fw = v.hue === 'white' ? w * 1.35 : w;
	const front = flowerDef('f0', v, size * 1.22, fw, { tilt: 0.28, turn: 0 }, lite ? 0 : 2, rng);
	const buds = [budDef('b0', v, size * 0.5, w, false)];
	if (lite) return { front, turned: [], buds };
	return {
		front,
		turned: [flowerDef('f1', v, size, fw, { tilt: 0.95, turn: 0 }, 0, rng)],
		buds: [...buds, budDef('b1', v, size * 0.46, w, true)],
	};
}

/** 叶：宽椭圆，渐尖，缘有细齿，厚而光亮。三种姿态：正面、狭些（斜着看）、背面。 */
function leafDefs(
	size: number,
	w: number,
	rng: Rng,
	veins: number,
	lite = false,
): { face: Def; slim: Def; back: Def } {
	const form = {
		length: size,
		width: size * 0.5,
		widest: 0.45,
		fullness: 0.72,
		acumen: 0.2,
		serrate: { count: lite ? 6 : 11, depth: 0.04 },
		stalk: size * 0.09,
		bend: 0.4,
	};
	const r = rng.fork('leaf');
	const paint = { halfTint: true, veins, w };
	const face = makeDef('lf', leafShapes(form, paint, r).shapes);
	// 小图里只留一种叶，省下两个定义。
	if (lite) return { face, slim: face, back: face };
	return {
		face,
		slim: makeDef(
			'ls',
			leafShapes({ ...form, width: size * 0.34, bend: -0.5 }, { ...paint, veins: 0 }, r).shapes,
		),
		back: makeDef('lb', leafShapes(form, { back: true, w }, r).shapes),
	};
}

type LeafDefs = ReturnType<typeof leafDefs>;

/** 沿枝放叶：互生，向两侧斜出，越近枝梢越密。让开的位置（花、苞）不放。 */
function stemLeaves(
	scene: Ctx['scene'],
	l: Limb,
	defs: LeafDefs,
	from: number,
	gap: number,
	scale: number,
	rng: Rng,
): void {
	let side: 1 | -1 = rng.sign();
	for (let t = from; t < 0.94; t += (gap / 100) * rng.range(0.8, 1.2) * (1.15 - t * 0.5)) {
		const { p, dir } = l.at(t);
		side = -side as 1 | -1;
		let a = angleOf(dir) + side * rng.range(0.7, 1.15);
		if (Math.sin(a) < -0.35) a += side * 0.3;
		const roll = rng();
		const def = roll < 0.18 ? defs.back : roll < 0.38 ? defs.slim : defs.face;
		const size = scale * rng.range(0.8, 1.05);
		// 离入画的那条边太近的叶不放：叶一转就会越过边。
		if (p[0] - def.r * size < 1) continue;
		scene.add({
			kind: 'leaf',
			step: l.step + t,
			origin: p,
			z: 1,
			uses: [{ def, at: p, rot: a, scale: size, flip: rng.chance(0.5) }],
		});
	}
}

/** 枝梢的一簇叶：从花托底下向四周散开，托着上面的花或苞。 */
function rosette(
	scene: Ctx['scene'],
	l: Limb,
	defs: LeafDefs,
	count: number,
	scale: number,
	rng: Rng,
): void {
	const { p, dir } = l.at(1);
	const base = angleOf(dir);
	for (let i = 0; i < count; i++) {
		const f = count === 1 ? 0 : (i / (count - 1)) * 2 - 1;
		const a = base + f * rng.range(1.1, 1.5) + rng.range(-0.15, 0.15);
		const roll = rng();
		const def = roll < 0.15 ? defs.back : roll < 0.4 ? defs.slim : defs.face;
		const size = scale * rng.range(0.8, 1.1) * (1 - Math.abs(f) * 0.12);
		if (p[0] - def.r * size < 1) continue;
		scene.add({
			kind: 'leaf',
			step: l.step + 0.95 + i * 0.01,
			origin: p,
			z: 1,
			uses: [{ def, at: p, rot: a, scale: size, flip: rng.chance(0.5) }],
		});
	}
}

/** 各比例下入画点的高度与老干梢头的落点（按画框的比例）。 */
const frame = {
	wide: {
		y: [0.62, 0.8],
		to: [
			[0.7, 0.86],
			[0.2, 0.38],
		],
	},
	square: {
		y: [0.66, 0.84],
		to: [
			[0.66, 0.82],
			[0.28, 0.44],
		],
	},
	tall: {
		y: [0.78, 0.92],
		to: [
			[0.46, 0.62],
			[0.12, 0.26],
		],
	},
} as const;

/** 枝梢的着花位置：花托略前出，花朝着枝的走向。 */
function tipSite(l: Limb, r: number): Site {
	const end = l.at(1);
	return {
		p: add(end.p, polar(angleOf(end.dir), r * 0.3)),
		out: angleOf(end.dir),
		tip: true,
		step: l.step + 1,
	};
}

function spray(ctx: Ctx, v: Shancha): Pt {
	const { scene, rng, W, H } = ctx;
	const m = Math.min(W, H);
	const k = m / 400;
	// 瘦长或扁宽的画框里，花和叶放大些，枝也短些，免得疏疏落落。
	const z = ctx.aspect === 'square' ? k : k * 1.22;
	const f = frame[ctx.aspect];
	const anchor: Pt = [0, H * rng.range(f.y[0], f.y[1])];
	const target: Pt = [W * rng.range(f.to[0][0], f.to[0][1]), H * rng.range(f.to[1][0], f.to[1][1])];
	const a0 = angleOf(sub(target, anchor)) + rng.range(-0.1, 0.1);
	const length = dist(anchor, target) * (ctx.aspect === 'tall' ? 0.9 : 1);
	const w0 = m * rng.range(0.034, 0.044);

	// 主枝：粗而光滑，弯得缓。
	const trunkPts = walk(
		anchor,
		a0,
		length,
		{
			segs: 4,
			wobble: 0.07,
			kink: { chance: 0.2, angle: deg(9) },
			pull: { angle: a0, k: 0.35, target },
			arc: rng.range(-0.05, 0.05),
		},
		rng,
	);
	const trunk = limb(trunkPts, widths(trunkPts, w0, 3.4 * k, 0.05), 0);
	const limbs: Limb[] = [trunk];
	// 斜出的分枝：每根梢头各顶一朵花或一个苞，所以长短错落。
	const forks = rng.int(3, 4);
	for (let i = 0; i < forks; i++) {
		const t = 0.28 + (i / forks) * 0.5 + rng.range(-0.04, 0.04);
		const side = i % 2 === 0 ? -1 : 1;
		const a = sideAngle(trunk, t, side, deg(rng.range(28, 46)));
		const pts = walk(
			sprout(trunk, t),
			a,
			length * rng.range(0.26, 0.42),
			{
				segs: 3,
				wobble: 0.06,
				kink: { chance: 0.15, angle: deg(7) },
				pull: { angle: a, k: 0.25 },
				arc: side < 0 ? 0.1 : -0.1,
			},
			rng,
		);
		limbs.push(limb(pts, widths(pts, Math.max(trunk.at(t).w * 0.55, 3 * k), 2.4 * k, 0.05), 1 + t));
	}
	limbs.forEach((l, i) => {
		drawLimb(scene, l, {
			color: 'bark',
			tension: 0.8,
			flatStart: i === 0,
			w: 1.6,
			entry: { W, H },
		});
	});

	const r = 33 * z;
	const defs = leafDefs(54 * z, 0.8, rng.fork('leaves'), 3);
	// 主枝下半截光着，叶从中段才开始；分枝上叶疏些，梢头一簇。
	stemLeaves(scene, trunk, defs, 0.46, 18, 1, rng);
	for (const l of limbs.slice(1)) stemLeaves(scene, l, defs, 0.3, 28, 0.9, rng);
	for (const [i, l] of limbs.entries())
		rosette(scene, l, defs, i === 0 ? 4 : 3, i === 0 ? 1.05 : 0.95, rng);

	const b = blooms(v, 31 * z, 0.8, rng.fork('blooms'));
	// 梢头之外，叶腋里也开花：沿枝稀稀地取几处。
	const sites = [
		...limbs.map((l) => tipSite(l, r)),
		...limbs.flatMap((l) => alongSites(l, 75 * z, 0.45, r, rng).filter((s) => !s.tip)),
	];
	const focus: Pt = [W * rng.range(0.4, 0.58), H * rng.range(0.3, 0.46)];
	blossom(
		scene,
		sites,
		b,
		{
			focus,
			open: rng.int(3, 4),
			buds: rng.int(2, 3),
			r,
			anchor,
			overlap: 0.8,
			frontShare: 0.6,
		},
		rng,
	);
	return anchor;
}

function sprig(ctx: Ctx, v: Shancha): Pt {
	const { scene, rng } = ctx;
	const anchor: Pt = [0, 120 * rng.range(0.68, 0.8)];
	const a0 = deg(rng.range(-36, -22));
	const pts = walk(
		anchor,
		a0,
		rng.range(60, 70),
		{
			segs: 3,
			wobble: 0.05,
			kink: { chance: 0.25, angle: deg(8) },
			pull: { angle: a0, k: 0.4 },
			arc: -0.04,
		},
		rng,
	);
	const main = limb(pts, widths(pts, 5.2, 3, 0.06), 0);
	const t = rng.range(0.4, 0.55);
	const a = sideAngle(main, t, -1, deg(rng.range(40, 58)));
	const twigPts = walk(
		sprout(main, t),
		a,
		rng.range(24, 30),
		{ segs: 2, wobble: 0.06, arc: 0.1 },
		rng,
	);
	const twig = limb(twigPts, widths(twigPts, 3, 2.2), 1 + t);
	drawLimb(scene, main, {
		color: 'bark',
		tension: 0.8,
		flatStart: true,
		w: 1.5,
		entry: { W: 120, H: 120 },
	});
	drawLimb(scene, twig, { color: 'bark', tension: 0.8, w: 1.3 });
	const defs = leafDefs(36, 0.95, rng.fork('leaves'), 0, true);
	stemLeaves(scene, main, defs, 0.4, 40, 0.95, rng);
	rosette(scene, main, defs, 3, 0.95, rng);
	rosette(scene, twig, defs, 2, 0.8, rng);
	const b = blooms(v, 13, 0.9, rng.fork('blooms'), true);
	// 大的一朵顶在主枝梢，枝杈梢头是苞。
	const sites = [tipSite(main, 14), tipSite(twig, 9)];
	blossom(
		scene,
		sites,
		b,
		{ focus: [64, 48], open: 1, buds: 1, r: 14, anchor, overlap: 0.5, frontShare: 1 },
		rng,
	);
	return anchor;
}

/** 单朵：五片圆瓣围着一大团金黄的花蕊（和芙蓉深色的小花心分得开）；重瓣的改画两圈瓣。线相对粗，瓣数不能多。 */
function bloom(ctx: Ctx, v: Shancha): Pt {
	const size = 13;
	const edge = hueKey(v.hue, 'edge');
	const ring = (n: number, k: number, lift: number, body: ColorKey, phase = 0): Ring => ({
		n,
		form: {
			length: size * k,
			width: size * k * 1.02,
			widest: 0.6,
			fullness: 0.46,
			base: 0.34,
			tip: 'round',
			points: 2,
		},
		lift,
		r0: size * 0.08,
		phase,
		jitter: 0.25,
		colors: { body, edge },
		w: 1,
	});
	const spec: FlowerSpec =
		v.form === 'double'
			? {
					rings: [
						ring(5, 1, 0.1, v.hue),
						ring(3, 0.66, 0.4, v.hue === 'white' ? 'white-deep' : hueKey(v.hue, 'deep'), 0.5),
					],
				}
			: {
					rings: [ring(5, 1, 0.1, v.hue)],
					stamens: {
						count: 7,
						length: size * 0.36,
						lift: 1.1,
						z0: size * 0.04,
						filament: 'filament',
						anther: 'gold',
						dot: 2,
						w: 0.5,
					},
					disk: { r: size * 0.28, z0: size * 0.02, color: 'yellow' },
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

export const shancha: Species<Shancha> = {
	variety(rng) {
		let x = rng();
		let kind = kinds[0] as (typeof kinds)[number];
		for (const k of kinds) {
			x -= k.weight;
			if (x < 0) {
				kind = k;
				break;
			}
		}
		const y = rng();
		const form: Form = y < kind.single ? 'single' : y < kind.single + kind.semi ? 'semi' : 'double';
		return { label: `${formName[form]}${kind.label}`, hue: kind.hue, form };
	},
	spray,
	sprig,
	bloom,
};
