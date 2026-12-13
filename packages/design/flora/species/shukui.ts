/**
 * 七月 · 蜀葵。高大的草本，一根直茎从画框下缘偏左处长出，花沿茎自下而上排开，越往上越小，茎顶是花苞。
 * 花大而开展：五片宽瓣叠成浅盘，瓣缘微皱，喉部色深，中间立一根蕊柱，底下托着绿萼。
 * 叶圆而浅裂，叶缘起皱，叶柄长，基部的叶最大。
 */

import type { Rng } from '../../seed.ts';
import { type Limb, stem } from '../branch.ts';
import { pearl } from '../bud.ts';
import { buildFlower, dots, type FlowerSpec, strokes } from '../flower.ts';
import { blob, type Pt, taper } from '../geom.ts';
import { type ColorKey, type Hue, hueKey } from '../paint.ts';
import { type Def, makeDef, type Scene, type Shape } from '../scene.ts';
import type { Ctx, Species, Variety } from '../species.ts';

interface Kui extends Variety {
	hue: Hue;
	/** 喉部分染的颜色。 */
	eye: ColorKey;
}

const kinds: readonly (Kui & { weight: number })[] = [
	{ label: '粉蜀葵', hue: 'pink', eye: 'crimson', weight: 0.26 },
	{ label: '红蜀葵', hue: 'crimson', eye: 'crimson-deep', weight: 0.2 },
	{ label: '白蜀葵', hue: 'white', eye: 'yellow', weight: 0.12 },
	{ label: '紫心白葵', hue: 'white', eye: 'purple', weight: 0.08 },
	{ label: '黄蜀葵', hue: 'yellow', eye: 'crimson', weight: 0.12 },
	{ label: '紫蜀葵', hue: 'purple', eye: 'purple-deep', weight: 0.1 },
	{ label: '橘红葵', hue: 'vermilion', eye: 'vermilion-deep', weight: 0.12 },
];

/** 一朵蜀葵。L 是瓣长；detail 1 是小枝与上部的小花，2 是题头的大花；calyx 为假时不画萼（正面看不见）。 */
function flowerSpec(v: Kui, L: number, w: number, detail: 1 | 2, calyx = true): FlowerSpec {
	const points = detail === 2 ? 7 : 4;
	const outer = {
		n: 5,
		form: {
			length: L,
			width: L * 1.12,
			widest: 0.72,
			fullness: 0.4,
			base: 0.2,
			tip: points > 3 ? ('ruffle' as const) : ('round' as const),
			teeth: 0.03,
			points,
		},
		lift: 0.3,
		curl: -0.25,
		cup: 0.35,
		r0: L * 0.05,
		jitter: 0.35,
		colors: {
			body: v.hue,
			edge: hueKey(v.hue, 'edge'),
			tint: v.eye,
			vein: hueKey(v.hue, 'deep'),
		},
		tint: { region: 'root' as const, amount: 0.42, opacity: 0.85 },
		...(detail === 2 ? { veins: 4 } : {}),
		w,
	};
	return {
		rings: [
			outer,
			// 萼：五片绿的，压在瓣的后面，侧看时露出来。
			...(calyx
				? [
						{
							n: 5,
							form: {
								length: L * 0.42,
								width: L * 0.4,
								widest: 0.4,
								fullness: 0.6,
								base: 0.3,
								tip: 'point' as const,
								points: 2,
							},
							lift: -0.05,
							curl: 0.2,
							r0: L * 0.02,
							z0: -L * 0.08,
							jitter: 0.3,
							colors: { body: 'calyx-green' as const, edge: 'leaf-edge' as const },
							w,
						},
					]
				: []),
		],
		// 蕊柱：花丝并成一束朝向观看者，顶上聚着花药。
		stamens: {
			count: detail === 2 ? 12 : 8,
			length: L * 0.32,
			lift: 1.3,
			r0: L * 0.04,
			z0: L * 0.1,
			filament: 'filament',
			anther: 'gold',
			dot: Math.max(1.3, L * 0.075),
			w: Math.max(0.5, L * 0.025),
		},
	};
}

/** 花苞：绿萼包着一团瓣。 */
const budDef = (v: Kui, r: number, w: number): Def =>
	makeDef(
		'b',
		pearl({
			r,
			body: v.hue,
			edge: hueKey(v.hue, 'edge'),
			tint: hueKey(v.hue, 'deep'),
			calyx: 'calyx-green',
			w,
			tall: 1,
			sepal: 1.25,
		}),
	);

/**
 * 叶片：圆而五浅裂，叶基有个心形的缺口，叶缘起皱。原点在叶片正中，叶轴沿 +x，叶柄另画（见 leafOn）。
 * S 是叶片的长（缺口到叶尖）。
 */
function leafDef(key: string, S: number, back: boolean, w: number, fine: boolean, rng: Rng): Def {
	const R = S / 1.38;
	const cx = R * 0.52;
	const polarAt = (phi: number, k: number): Pt => [
		cx + Math.cos(phi) * R * k,
		Math.sin(phi) * R * k * 0.88,
	];
	const sinusX = polarAt(Math.PI, 0.38)[0];
	const shift = (p: Pt): Pt => [p[0] - sinusX - S * 0.5, p[1]];
	const outline: Pt[] = [];
	const n = fine ? 24 : 18;
	for (let i = 0; i < n; i++) {
		const phi = Math.PI + ((i + 0.5) / n) * Math.PI * 2;
		let r = 0.88 + 0.12 * Math.cos(5 * phi) + (fine ? 0.025 * Math.sin(15 * phi + 1) : 0);
		r *= 1 - 0.5 * Math.exp(-((((phi % (Math.PI * 2)) - Math.PI) / 0.3) ** 2));
		outline.push(shift(polarAt(phi, r * rng.range(0.97, 1.03))));
	}
	const tips = [0, 1, 2, 3, 4].map((i) => ((i - 2) * 2 * Math.PI) / 5);
	const shapes: Shape[] = [
		{
			path: blob(outline, 0.7),
			role: 'body',
			color: back ? 'leaf-back' : 'leaf',
			edge: 'leaf-edge',
			w,
		},
	];
	if (!back) {
		// 阴阳叶：沿中轴把下半片染深。
		const half: Pt[] = [shift(polarAt(0, 0.05)), shift(polarAt(0, 0.8))];
		for (let i = 1; i <= 6; i++) half.push(shift(polarAt((i / 7) * Math.PI * 0.92, 0.82)));
		half.push(shift(polarAt(Math.PI, 0.45)));
		shapes.push({ path: blob(half, 0.7), role: 'tint', color: 'leaf-deep', opacity: 0.65 });
	}
	const vein: ColorKey = back ? 'leaf-deep' : 'vein';
	shapes.push({
		path: strokes(
			tips.map((phi) => [
				shift(polarAt(phi, 0.05)),
				shift(polarAt(phi, 0.5)),
				shift(polarAt(phi, 0.86)),
			]),
		),
		role: 'vein',
		color: vein,
		w: w * 0.6,
	});
	// 侧脉：每条主脉旁斜出两对。小图里省掉。
	if (fine)
		shapes.push({
			path: strokes(
				tips.flatMap((phi) =>
					[0.38, 0.6].flatMap((t) =>
						[-1, 1].map((side) => [
							shift(polarAt(phi, t)),
							shift(polarAt(phi + side * 0.3, t + 0.2)),
						]),
					),
				),
			),
			role: 'vein',
			color: vein,
			w: w * 0.4,
		});
	return makeDef(key, shapes);
}

type Side = 1 | -1;

/**
 * 一片叶：叶柄接在茎上 t 处，叶片朝茎的 side 一侧斜上伸出，略垂。S 是 def 里叶片的长。
 * 叶片要整个落在画框里：伸出去了就把叶子收得更竖，还不行再往茎上方挪一点。
 */
function leafOn(
	scene: Scene,
	l: Limb,
	t0: number,
	side: Side,
	spread: number,
	def: Def,
	S: number,
	scale: number,
): void {
	const room = scene.width > 200 ? 12 : 4;
	for (let i = 0; i < 12; i++) {
		const sc = scale * (1 - 0.03 * i);
		const reach = def.r * sc;
		const t = Math.min(0.95, t0 + 0.02 * i);
		const a = -Math.PI / 2 + side * spread * (1 - 0.06 * i);
		const droop = a + (Math.PI / 2 - a) * 0.22;
		const from = l.at(t).p;
		const base: Pt = [
			from[0] + Math.cos(droop) * S * 0.55 * sc,
			from[1] + Math.sin(droop) * S * 0.55 * sc,
		];
		const cx = base[0] + Math.cos(droop) * S * 0.5 * sc;
		const cy = base[1] + Math.sin(droop) * S * 0.5 * sc;
		const inside =
			cx - reach >= room && cx + reach <= scene.width - room && cy + reach <= scene.height - room;
		if (inside || i === 11) {
			const w0 = S * 0.045 * sc;
			scene.add({
				kind: 'leaf',
				step: l.step + t,
				origin: from,
				z: 1,
				shapes: [
					{
						path: taper([from, base], [w0, w0 * 0.65], { tip: 0.3, flatStart: false }),
						role: 'body',
						color: 'stem',
						w: 1,
					},
				],
				uses: [{ def, at: [cx, cy], rot: droop, scale: sc }],
			});
			return;
		}
	}
}

/** 一根短梗：从茎上的 from 伸到 to，压在茎和叶下面。 */
function pedicel(scene: Scene, from: Pt, to: Pt, w: number, step: number): void {
	const mid: Pt = [(from[0] + to[0]) / 2, (from[1] + to[1]) / 2];
	scene.add({
		kind: 'branch',
		step,
		origin: from,
		z: -1,
		shapes: [
			{
				path: taper([from, mid, to], [w, w * 0.9, w * 0.8], { tip: 0.4, flatStart: false }),
				role: 'body',
				color: 'stem',
				w: 1,
			},
		],
	});
}

interface Blossom {
	l: Limb;
	t: number;
	side: Side;
	def: Def;
	/** 这朵花的瓣长；def 是按 ref 的瓣长画的，放进去时按比例缩放。 */
	L: number;
	ref: number;
	step: number;
	/** 画的层：主花在最上。 */
	z?: number;
}

/** 茎上 t 处伸出一根短梗，顶一朵花；花离茎的远近随花的大小。 */
function blossom(scene: Scene, o: Blossom, k: number, rng: Rng): void {
	const { p } = o.l.at(o.t);
	const off = o.L * rng.range(0.62, 0.78);
	// 整朵花（按外接圆算）要落在画框内，免得整幅画为了容下它缩小。
	const r = o.def.r * (o.L / o.ref) + 12;
	const x = Math.min(scene.width - r, Math.max(r, p[0] + o.side * off));
	const c: Pt = [x, Math.max(r, p[1] - o.L * rng.range(0.05, 0.25))];
	pedicel(scene, p, c, 2.4 * k, o.l.step + o.t);
	scene.add({
		kind: 'flower',
		step: o.step,
		origin: c,
		z: o.z ?? 2,
		uses: [
			{
				def: o.def,
				at: c,
				rot: o.side * rng.range(0.1, 0.35),
				scale: o.L / o.ref,
				flip: rng.chance(0.5),
			},
		],
	});
}

/** 茎上 t 处向 side 一侧伸出一根梗，顶一个花苞；scale 是相对 def 的缩放。 */
function budOn(
	scene: Scene,
	l: Limb,
	t: number,
	side: Side,
	def: Def,
	scale: number,
	len: number,
	step: number,
	rng: Rng,
): void {
	const { p } = l.at(t);
	const base: Pt = [p[0] + side * len * 0.8, p[1] - len * 0.3];
	pedicel(scene, p, base, 2.2, l.step + t);
	scene.add({
		kind: 'bud',
		step,
		origin: base,
		z: 2,
		uses: [{ def, at: base, rot: side * rng.range(0.15, 0.4), scale }],
	});
}

function spray(ctx: Ctx, v: Kui): Pt {
	const { scene, rng, W, H } = ctx;
	const tall = ctx.aspect === 'tall';
	const wide = ctx.aspect === 'wide';
	// 窄长的画框里花叶放大一些，免得一根细柱子立在中间。
	const k = (Math.min(W, H) / 400) * (tall ? 1.15 : 1);
	const s: Side = rng.chance(0.65) ? 1 : -1;
	const o: Side = -s as Side;
	const mx = (x: number) => (s > 0 ? x : 1 - x) * W;
	const at = (lo: number, hi: number) => rng.range(lo, hi);
	const anchor: Pt = [mx(wide ? at(0.27, 0.35) : at(0.37, 0.45)), H];
	const top: Pt = [anchor[0] + s * W * (wide ? at(0.1, 0.2) : at(0.05, 0.12)), H * at(0.09, 0.15)];
	const w = 0.8;
	// 主花与一朵中等的花各画一次，其余的花是中等那朵的缩放与翻转，省体积。
	const focal = makeDef(
		'fa',
		buildFlower(flowerSpec(v, 64 * k, w, 2), { tilt: at(0.4, 0.55), turn: 0 }, rng.fork('focal'))
			.shapes,
	);
	const mid = makeDef(
		'fb',
		buildFlower(flowerSpec(v, 50 * k, w, 1), { tilt: at(0.78, 0.92), turn: 0 }, rng.fork('mid'))
			.shapes,
	);
	const bud = budDef(v, 11 * k, w);
	const face = leafDef('lf', 96 * k, false, 0.8, true, rng.fork('leaf'));
	const back = leafDef('lb', 96 * k, true, 0.8, true, rng.fork('leaf-back'));
	// 次茎：主茎旁再立一根矮些的，顶一朵花，免得另一侧空着。
	if (wide || (!tall && rng.chance(0.6))) {
		const base: Pt = [mx(wide ? at(0.6, 0.68) : at(0.56, 0.64)), H];
		const subScale = wide ? at(0.92, 1.05) : at(0.8, 0.92);
		const r = mid.r * subScale + 12;
		const T: Pt = [
			Math.min(W - r, Math.max(r, mx(wide ? at(0.76, 0.84) : at(0.78, 0.84)))),
			H * (wide ? at(0.38, 0.5) : at(0.5, 0.62)),
		];
		const sub = stem(scene, base, T, 4 * k, 0, rng, { entry: { W, H }, w: 1.2, arc: s * 0.03 });
		leafOn(scene, sub, 0.2, s, 0.8, face, 96 * k, 0.5);
		scene.add({
			kind: 'flower',
			step: 12,
			origin: T,
			z: 2,
			uses: [{ def: mid, at: T, rot: s * at(0.1, 0.3), scale: subScale, flip: rng.chance(0.5) }],
		});
		budOn(scene, sub, 0.7, o, bud, 0.8, 14 * k, 13, rng);
	}
	const main = stem(scene, anchor, top, 7 * k, 0, rng, {
		entry: { W, H },
		w: 1.4,
		arc: -s * at(0.02, 0.05),
	});
	// 基部的叶最大、最平，往上渐小渐竖；中段留出茎，让直茎看得见。
	const leaves: [number, Side, number, number][] = tall
		? [
				[0.05, o, 0.9, 1.15],
				[0.12, s, 0.85, 1],
				[0.3, o, 0.62, 0.8],
				[0.5, s, 0.46, 0.7],
				[0.7, o, 0.38, 0.6],
			]
		: [
				[0.05, o, 0.9, 1.15],
				[0.13, s, 0.85, 1],
				[0.3, o, 0.6, 0.8],
				[0.5, s, 0.44, 0.7],
			];
	for (const [t, side, sc, spread] of leaves) {
		const def = t > 0.25 && rng.chance(0.2) ? back : face;
		leafOn(scene, main, t, side, spread * at(0.9, 1.1), def, 96 * k, sc * at(0.92, 1.05));
	}
	// 主花多半在斜出的一侧，偶尔换到另一侧。
	const fs: Side = rng.chance(0.3) ? o : s;
	const os = -fs as Side;
	const flowers: Blossom[] = [
		{
			l: main,
			t: tall ? at(0.38, 0.42) : at(0.28, 0.38),
			side: os,
			def: mid,
			L: at(44, 52) * k,
			ref: 50 * k,
			step: 11,
		},
		{
			l: main,
			t: tall ? at(0.58, 0.64) : at(0.5, 0.62),
			side: fs,
			def: focal,
			L: at(60, 66) * k,
			ref: 64 * k,
			step: 14,
			z: 3,
		},
		{
			l: main,
			t: tall ? at(0.78, 0.84) : at(0.74, 0.82),
			side: os,
			def: mid,
			L: at(32, 38) * k,
			ref: 50 * k,
			step: 12,
		},
	];
	if (tall) {
		flowers.push({
			l: main,
			t: at(0.17, 0.22),
			side: fs,
			def: mid,
			L: at(46, 52) * k,
			ref: 50 * k,
			step: 10,
		});
	} else if (rng.chance(0.2)) {
		flowers.shift();
	}
	for (const f of flowers) blossom(scene, f, k, rng);
	budOn(scene, main, 0.9, fs, bud, 1, 18 * k, 16, rng);
	budOn(scene, main, 0.95, os, bud, 0.72, 12 * k, 17, rng);
	scene.add({
		kind: 'bud',
		step: 18,
		origin: top,
		z: 2,
		uses: [{ def: bud, at: top, rot: s * at(0.05, 0.2), scale: 0.72 }],
	});
	return anchor;
}

function sprig(ctx: Ctx, v: Kui): Pt {
	const { scene, rng } = ctx;
	// 花在茎的哪一侧、高低、有几个苞、叶的大小与朝向都随机，免得每一枝都一个样。
	const s: Side = rng.chance(0.6) ? 1 : -1;
	const anchor: Pt = [rng.range(40, 50), 120];
	const top: Pt = [anchor[0] + rng.range(8, 22) * (rng.chance(0.7) ? 1 : -0.5), rng.range(12, 20)];
	const main = stem(scene, anchor, top, 3, 0, rng, {
		entry: { W: 120, H: 120 },
		w: 1.3,
		arc: -0.03,
	});
	const face = leafDef('lf', 34, false, 1, false, rng.fork('leaf'));
	leafOn(
		scene,
		main,
		rng.range(0.1, 0.16),
		-s as Side,
		rng.range(0.95, 1.2),
		face,
		34,
		rng.range(0.75, 0.95),
	);
	if (rng.chance(0.8))
		leafOn(
			scene,
			main,
			rng.range(0.24, 0.32),
			s,
			rng.range(0.9, 1.2),
			face,
			34,
			rng.range(0.55, 0.7),
		);
	const flower = makeDef(
		'f',
		buildFlower(
			flowerSpec(v, 24, 1, 1, false),
			{ tilt: rng.range(0.5, 0.7), turn: 0 },
			rng.fork('flower'),
		).shapes,
	);
	const L = rng.range(22, 26);
	blossom(
		scene,
		{ l: main, t: rng.range(0.44, 0.58), side: s, def: flower, L, ref: 24, step: 10, z: 3 },
		1,
		rng,
	);
	const bud = budDef(v, 5, 0.9);
	budOn(scene, main, rng.range(0.78, 0.84), -s as Side, bud, 1, 8, 12, rng);
	scene.add({
		kind: 'bud',
		step: 13,
		origin: top,
		z: 2,
		uses: [{ def: bud, at: top, rot: 0.1, scale: 0.85 }],
	});
	return anchor;
}

/**
 * 单朵小图：32 像素里看不出一瓣瓣的遮挡，改画五裂的一圈轮廓，加五道瓣缝、一块深色的喉部和几粒花药。
 */
function bloom(ctx: Ctx, v: Kui): Pt {
	const R = 14.5;
	// 五个圆瓣：每瓣取肩、顶、肩三点，瓣间的缺口收得深一点。
	const lobed = (r: number, notch: number): { pts: Pt[]; notches: Pt[] } => {
		const pts: Pt[] = [];
		const notches: Pt[] = [];
		for (let i = 0; i < 5; i++) {
			const a = (i / 5) * Math.PI * 2 - Math.PI / 2;
			for (const [da, k] of [
				[-0.5, notch],
				[-0.27, 0.95],
				[0, 1],
				[0.27, 0.95],
			] as const) {
				const aa = a + da * ((Math.PI * 2) / 5);
				const p: Pt = [Math.cos(aa) * r * k, Math.sin(aa) * r * k];
				pts.push(p);
				if (da === -0.5) notches.push(p);
			}
		}
		return { pts, notches };
	};
	const edge = hueKey(v.hue, 'edge');
	const outer = lobed(R, 0.76);
	const seams = outer.notches.map((p): Pt[] => [
		[0, 0],
		[p[0] * 0.98, p[1] * 0.98],
	]);
	const shapes: Shape[] = [
		{ path: blob(outer.pts, 0.9), role: 'body', color: v.hue, edge, w: 0.9 },
		{ path: strokes(seams), role: 'vein', color: edge, w: 0.5 },
		{ path: blob(lobed(R * 0.5, 0.7).pts, 0.9), role: 'tint', color: v.eye },
		{
			path: dots([
				[0, -1.5],
				[-1.6, 0.8],
				[1.6, 0.8],
			]),
			role: 'dot',
			color: 'gold',
			w: 2.4,
		},
	];
	// 外接圆按实际的半径给：包围盒的对角会把花缩小三成。
	const def: Def = { key: 'f', shapes, r: R + 0.5 };
	ctx.scene.add({
		kind: 'flower',
		step: 0,
		origin: [16, 16],
		z: 0,
		uses: [{ def, at: [16, 16], rot: ctx.rng.range(0, 1.2) }],
	});
	return [16, 16];
}

export const shukui: Species<Kui> = {
	variety(rng) {
		let x = rng();
		for (const kind of kinds) {
			x -= kind.weight;
			if (x < 0) return { label: kind.label, hue: kind.hue, eye: kind.eye };
		}
		return { label: '粉蜀葵', hue: 'pink', eye: 'crimson' };
	},
	spray,
	sprig,
	bloom,
};
