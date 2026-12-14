/**
 * 六月 · 荷。草本，几根长梗从画框下缘偏左处长出：一枝花、一两张大叶、一个花苞。
 * 荷叶是盾状的圆叶，叶柄接在叶心，叶脉从叶心放射，叶缘起伏；斜着看成椭圆，叶面或仰成碗、或垂成伞。
 * 花瓣是船形的尖瓣，瓣尖染深（粉荷是白瓣红尖），花心一只莲蓬围着一圈金蕊。
 */

import type { Rng } from '../../seed.ts';
import { drawLimb, limb, walk, widths } from '../branch.ts';
import { buildFlower, dots, type FlowerSpec, type Ring, strokes } from '../flower.ts';
import { add, angleOf, blob, dist, type Pt, polar, sub } from '../geom.ts';
import type { ColorKey } from '../paint.ts';
import { project, type View } from '../petal.ts';
import { makeDef, type Scene, type Shape } from '../scene.ts';
import type { Ctx, Species, Variety } from '../species.ts';

interface He extends Variety {
	/** 瓣的本色与瓣尖的染色。 */
	body: ColorKey;
	tip: ColorKey;
	edge: ColorKey;
}

const kinds: readonly (He & { weight: number })[] = [
	{ label: '粉荷', body: 'white', tip: 'pink-deep', edge: 'pink-edge', weight: 0.45 },
	{ label: '红莲', body: 'pink', tip: 'crimson', edge: 'pink-edge', weight: 0.35 },
	{ label: '白莲', body: 'white', tip: 'white-deep', edge: 'white-edge', weight: 0.2 },
];

/**
 * 荷叶：以叶心为原点的一张盾形圆叶。cup 为正是叶缘上翘的碗，为负是下垂的伞；
 * detail 决定叶缘取点的疏密与叶脉的条数。
 */
function lotusLeaf(
	R: number,
	view: View,
	cup: number,
	rng: Rng,
	w: number,
	detail: number,
): Shape[] {
	const n = 10 + detail * 6;
	const p1 = rng.range(0, 6.28);
	const p2 = rng.range(0, 6.28);
	const rim = (t: number, k = 1) => {
		const a = (t / n) * Math.PI * 2;
		const r = R * (1 + 0.05 * Math.sin(5 * a + p1) + 0.03 * Math.sin(11 * a + p2)) * k;
		const z = cup * R * 0.4 * k * k + R * 0.06 * Math.sin(7 * a + p2) * k;
		return project(Math.cos(a) * r, Math.sin(a) * r, z, view).p;
	};
	const edge: Pt[] = [];
	for (let i = 0; i < n; i++) edge.push(rim(i));
	const shapes: Shape[] = [
		{ path: blob(edge, 0.8), role: 'body', color: 'leaf', edge: 'leaf-edge', w },
	];
	const veins = 8 + detail * 2;
	const step = n / veins;
	// 叶面的褶：相邻两条叶脉之间隔一格染深，平面化地画出荷叶的起伏。
	for (let k = 0; k < veins; k += 2) {
		const sector: Pt[] = [[0, 0]];
		for (let j = 0; j <= 2; j++) sector.push(rim(k * step + (j / 2) * step, 0.9));
		shapes.push({ path: blob(sector, 0.6), role: 'tint', color: 'leaf-deep', opacity: 0.55 });
	}
	const lines: Pt[][] = [];
	for (let k = 0; k < veins; k++)
		lines.push([[0, 0], rim(k * step + rng.range(-0.2, 0.2), 0.55), rim(k * step, 0.92)]);
	shapes.push({ path: strokes(lines), role: 'vein', color: 'vein', w: w * 0.6 });
	shapes.push({ path: dots([[0, 0]]), role: 'dot', color: 'leaf-deep', w: R * 0.08 });
	return shapes;
}

/** 荷花：三圈船形尖瓣越往里越立，瓣尖染深；花心莲蓬与金蕊。detail 0 是单朵小图。 */
function flowerSpec(v: He, L: number, w: number, detail: 0 | 1 | 2): FlowerSpec {
	const form = (k: number) => ({
		length: L * k,
		width: L * k * 0.62,
		widest: 0.58,
		fullness: 0.95,
		base: 0.3,
		tip: 'point' as const,
		points: detail === 0 ? 2 : 3,
	});
	// 荷瓣背面的瓣尖同样带色。小图不用分染：外圈整瓣用瓣尖的颜色，里圈用本色，省下一半的形。
	const tinted = { body: v.body, edge: v.edge, tint: v.tip, vein: v.tip };
	const colors = detail === 0 ? { body: v.tip, edge: v.edge } : tinted;
	const tint =
		detail === 2
			? { region: 'tip' as const, amount: 0.4, opacity: 0.75, back: true }
			: { region: 'tip' as const, amount: 0.4, back: true };
	const ring = (
		n: number,
		k: number,
		lift: number,
		curl: number,
		r0: number,
		z0: number,
		phase: number,
	): Ring => ({
		n,
		form: form(k),
		lift,
		curl,
		cup: 0.4,
		r0: L * r0,
		z0: L * z0,
		phase,
		jitter: 0.5,
		colors,
		...(detail === 0 ? {} : { tint }),
		w,
		...(detail === 2 ? { veins: 3 } : {}),
	});
	const rings =
		detail === 0
			? [
					ring(5, 1, 0.55, -0.1, 0.1, 0, 0),
					{ ...ring(3, 0.9, 1.1, 0.15, 0.08, 0.04, 0.5), colors: { body: v.body, edge: v.edge } },
				]
			: detail === 1
				? [ring(5, 1, 0.55, -0.15, 0.1, 0, 0), ring(4, 0.92, 1.05, 0.15, 0.08, 0.04, 0.5)]
				: [
						ring(5, 1, 0.55, -0.15, 0.1, 0, 0),
						ring(5, 0.95, 0.95, 0.1, 0.08, 0.04, 0.5),
						ring(4, 0.82, 1.3, 0.2, 0.06, 0.1, 0.25),
					];
	const disk = {
		r: L * 0.17,
		z0: L * 0.28,
		color: 'leaf-back' as const,
		edge: 'leaf-edge' as const,
	};
	// 单朵侧看，莲蓬藏在里圈瓣后面，不画。
	if (detail === 0) return { rings };
	if (detail === 1) return { rings, disk };
	return {
		rings,
		disk: { ...disk, dots: { count: 9, color: 'leaf-deep', size: L * 0.045 } },
		stamens: {
			count: 22,
			length: L * 0.17,
			lift: 0.95,
			r0: L * 0.15,
			z0: L * 0.12,
			filament: 'gold',
			anther: 'gold',
			dot: Math.max(1.2, L * 0.035),
			w: Math.max(0.4, L * 0.012),
		},
	};
}

/** 一根荷梗：从画框下缘的 base 长到 top，微弯；梗上的小刺用点表示。 */
function stalk(
	scene: Scene,
	base: Pt,
	top: Pt,
	w0: number,
	step: number,
	rng: Rng,
	frame: { W: number; H: number },
): void {
	const a = angleOf(sub(top, base));
	const pts = walk(
		base,
		a + rng.sign() * rng.range(0.1, 0.22),
		dist(base, top) * 1.03,
		{ segs: 5, wobble: 0.03, pull: { angle: a, k: 0.32, target: top } },
		rng,
	);
	pts[pts.length - 1] = top;
	const l = limb(pts, widths(pts, w0, w0 * 0.7, 0), step);
	const prickles: Pt[] = [];
	for (let i = 0; i < 7; i++) {
		const t = rng.range(0.08, 0.9);
		const { p, dir, w } = l.at(t);
		prickles.push(add(p, polar(angleOf(dir) + (i % 2 ? 1.57 : -1.57), w * 0.55)));
	}
	drawLimb(scene, l, {
		color: 'stem',
		flatStart: true,
		tip: 0.2,
		entry: frame,
		w: 1.2,
		extra: [{ path: dots(prickles), role: 'dot', color: 'leaf-deep', w: Math.max(1, w0 * 0.3) }],
	});
}

const flowerDef = (spec: FlowerSpec, view: View, rng: Rng) =>
	makeDef('f', buildFlower(spec, view, rng).shapes);

/** 荷苞：上尖下圆的桃形，瓣尖染色，两道瓣缝。 */
function budDef(v: He, r: number, w: number) {
	const out: Pt[] = [
		[0, -r * 2.1],
		[r * 0.55, -r * 1.35],
		[r * 0.95, -r * 0.55],
		[r * 0.7, 0],
		[0, r * 0.12],
		[-r * 0.7, 0],
		[-r * 0.95, -r * 0.55],
		[-r * 0.55, -r * 1.35],
	];
	const tip: Pt[] = [
		[0, -r * 2.05],
		[r * 0.48, -r * 1.35],
		[r * 0.62, -r * 1.05],
		[0, -r * 1.3],
		[-r * 0.62, -r * 1.05],
		[-r * 0.48, -r * 1.35],
	];
	return makeDef('b', [
		{ path: blob(out, 0.85), role: 'body', color: v.body, edge: v.edge, w },
		{ path: blob(tip, 0.8), role: 'tint', color: v.tip, opacity: 0.8 },
		{
			path: strokes([
				[
					[0, -r * 2.05],
					[r * 0.25, -r * 1],
					[r * 0.15, 0],
				],
				[
					[-r * 0.1, -r * 1.9],
					[-r * 0.55, -r * 0.9],
					[-r * 0.45, -r * 0.05],
				],
			]),
			role: 'vein',
			color: v.edge,
			w: w * 0.7,
		},
	]);
}

/** 莲蓬：倒圆锥的侧面，顶面一圈莲子，底下几片残瓣。 */
function podDef(r: number, w: number) {
	const top: Pt[] = [];
	for (let i = 0; i < 8; i++) {
		const a = (i / 8) * Math.PI * 2;
		top.push([Math.cos(a) * r, -r * 0.9 + Math.sin(a) * r * 0.28]);
	}
	const body: Pt[] = [
		[-r, -r * 0.9],
		[-r * 0.55, -r * 0.2],
		[0, r * 0.05],
		[r * 0.55, -r * 0.2],
		[r, -r * 0.9],
		[0, -r * 0.65],
	];
	const seeds: Pt[] = [];
	for (let i = 0; i < 7; i++) {
		const a = (i / 7) * Math.PI * 2;
		seeds.push([Math.cos(a) * r * 0.55, -r * 0.9 + Math.sin(a) * r * 0.15]);
	}
	seeds.push([0, -r * 0.9]);
	return makeDef('p', [
		{ path: blob(body, 0.8), role: 'body', color: 'calyx-green', edge: 'leaf-edge', w },
		{ path: blob(top, 1), role: 'body', color: 'leaf-back', edge: 'leaf-edge', w },
		{ path: dots(seeds), role: 'dot', color: 'leaf-deep', w: r * 0.16 },
	]);
}

/** 一张荷叶连着它的梗。cup 为正是仰着的碗，为负是垂下的伞。 */
function leafOn(
	scene: Scene,
	base: Pt,
	c: Pt,
	R: number,
	cup: number,
	o: { step: number; rng: Rng; frame: { W: number; H: number }; detail: number; w: number },
): void {
	const { rng } = o;
	stalk(scene, base, c, R * 0.09, o.step, rng, o.frame);
	const def = makeDef(
		`l${o.step}`,
		lotusLeaf(R, { tilt: rng.range(0.95, 1.2), turn: 0 }, cup, rng, o.w, o.detail),
	);
	scene.add({
		kind: 'leaf',
		step: o.step + 0.5,
		origin: c,
		z: 1,
		uses: [{ def, at: c, rot: rng.range(-0.15, 0.15) }],
	});
}

function spray(ctx: Ctx, v: He): Pt {
	const { scene, rng, W, H } = ctx;
	const k = Math.min(W, H) / 400;
	const frame = { W, H };
	const tall = ctx.aspect === 'tall';
	// s 是花所在的一侧：大叶在花的另一侧略低，伞叶、花苞或莲蓬补在花这一侧的下方。
	const s = rng.chance(0.65) ? 1 : -1;
	const mx = (x: number) => (s > 0 ? x : 1 - x) * W;
	const anchor: Pt = [mx(rng.range(0.36, 0.46)), H];
	const foot = (dx: number): Pt => [anchor[0] + s * dx * k, H];
	const F: Pt = [mx(rng.range(0.6, 0.7)), H * rng.range(tall ? 0.16 : 0.18, tall ? 0.26 : 0.28)];
	const R = 96 * k * rng.range(0.92, 1.05);
	const C1: Pt = [mx(rng.range(0.24, 0.3)), H * rng.range(tall ? 0.42 : 0.38, tall ? 0.5 : 0.48)];
	leafOn(scene, foot(-5), C1, R, rng.range(0.35, 0.7), { step: 0, rng, frame, detail: 2, w: 0.8 });
	const C2: Pt = [mx(rng.range(0.74, 0.82)), H * rng.range(0.56, 0.68)];
	const low = rng();
	if (low < 0.45) {
		leafOn(scene, foot(7), C2, R * 0.55, rng.range(-0.7, -0.4), {
			step: 1,
			rng,
			frame,
			detail: 1,
			w: 0.8,
		});
	} else {
		stalk(scene, foot(7), C2, 3.2 * k, 1, rng, frame);
		const def = low < 0.8 ? budDef(v, 22 * k, 0.8) : podDef(32 * k, 0.8);
		scene.add({
			kind: 'bud',
			step: 2,
			origin: C2,
			z: 2,
			uses: [{ def, at: C2, rot: s * rng.range(0.05, 0.2) }],
		});
	}
	stalk(scene, foot(2), F, 4.4 * k, 2, rng, frame);
	const def = flowerDef(
		flowerSpec(v, 66 * k, 0.8, 2),
		{ tilt: rng.range(0.8, 0.95), turn: 0 },
		rng.fork('flower'),
	);
	scene.add({
		kind: 'flower',
		step: 10,
		origin: F,
		z: 3,
		uses: [{ def, at: F, rot: s * rng.range(-0.05, 0.15) }],
	});
	return anchor;
}

function sprig(ctx: Ctx, v: He): Pt {
	const { scene, rng } = ctx;
	const frame = { W: 120, H: 120 };
	const anchor: Pt = [rng.range(44, 52), 120];
	leafOn(scene, [anchor[0] - 2, 120], [rng.range(28, 34), rng.range(66, 72)], 24, 0.5, {
		step: 0,
		rng,
		frame,
		detail: 0,
		w: 1,
	});
	const F: Pt = [rng.range(70, 78), rng.range(38, 44)];
	stalk(scene, [anchor[0] + 2, 120], F, 2.4, 1, rng, frame);
	const def = flowerDef(flowerSpec(v, 26, 1, 1), { tilt: 1, turn: 0 }, rng.fork('flower'));
	scene.add({ kind: 'flower', step: 10, origin: F, z: 3, uses: [{ def, at: F, rot: 0 }] });
	return anchor;
}

/** 单朵：从斜上方看一朵开足的荷，几层尖瓣围成浅碗。小图要认得出是荷，不画成侧面的一束。 */
function bloom(ctx: Ctx, v: He): Pt {
	const def = flowerDef(flowerSpec(v, 14.5, 0.9, 0), { tilt: 0.55, turn: 0 }, ctx.rng);
	ctx.scene.add({
		kind: 'flower',
		step: 0,
		origin: [16, 16],
		z: 0,
		uses: [{ def, at: [16, 19], rot: 0 }],
	});
	return [16, 16];
}

export const he: Species<He> = {
	variety(rng) {
		let x = rng();
		for (const kind of kinds) {
			x -= kind.weight;
			if (x < 0) return { label: kind.label, body: kind.body, tip: kind.tip, edge: kind.edge };
		}
		return { label: '粉荷', body: 'white', tip: 'pink-deep', edge: 'pink-edge' };
	},
	spray,
	sprig,
	bloom,
};
