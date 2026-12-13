/**
 * 十二月 · 水仙。球根草本：鳞茎露在下缘，带状的长叶自颈部抽出、弯成弧，圆筒形的花葶立在叶丛当中，
 * 顶上托着一片干膜质的佛焰苞，苞里伞形地散出几朵花，全都朝同一侧。
 * 花被六片、白色，叠成两轮三角；中间一只金黄的杯状副冠，边缘起皱。
 */

import type { Rng } from '../../seed.ts';
import { stem } from '../branch.ts';
import { buildFlower, type FlowerSpec, strokes } from '../flower.ts';
import { blob, type Pt, taper } from '../geom.ts';
import type { ColorKey } from '../paint.ts';
import { project, type View } from '../petal.ts';
import { type Def, makeDef, type Scene, type Shape } from '../scene.ts';
import type { Ctx, Species, Variety } from '../species.ts';

interface Narcissus extends Variety {
	/** 副冠的口沿色。 */
	rim: ColorKey;
	/** 重瓣：副冠被一团皱瓣取代，花心矮而碎。 */
	double: boolean;
}

const kinds: readonly (Narcissus & { weight: number })[] = [
	{ label: '金盏银台', rim: 'yellow', double: false, weight: 0.5 },
	{ label: '红口水仙', rim: 'vermilion', double: false, weight: 0.2 },
	{ label: '玉玲珑', rim: 'yellow-deep', double: true, weight: 0.3 },
];

type Side = 1 | -1;

/** 点集的凸包（单调链）：副冠是个圆台，侧看的轮廓就是上下两圈点的凸包。 */
function hull(pts: readonly Pt[]): Pt[] {
	const sorted = [...pts].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
	const cross = (o: Pt, a: Pt, b: Pt) =>
		(a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
	const half = (list: readonly Pt[]) => {
		const out: Pt[] = [];
		for (const p of list) {
			while (out.length >= 2 && cross(out[out.length - 2] as Pt, out[out.length - 1] as Pt, p) <= 0)
				out.pop();
			out.push(p);
		}
		out.pop();
		return out;
	};
	return [...half(sorted), ...half([...sorted].reverse())];
}

/**
 * 副冠：圆台形的小杯，口沿六褶，里面颜色深。放在花被的前面（花轴朝向观看者的一侧），
 * 所以最后画。重瓣时杯矮而宽，口沿拥成一团。
 */
function cupShapes(v: Narcissus, L: number, view: View, detail: 0 | 1 | 2, w: number): Shape[] {
	const fine = detail === 2;
	const n = fine ? 16 : detail === 1 ? 10 : 7;
	const zb = L * 0.04;
	const rb = L * (v.double ? 0.26 : 0.2);
	const rr = L * (v.double ? 0.34 : 0.3);
	const height = L * (v.double ? 0.2 : 0.36);
	const base: Pt[] = [];
	const rim: Pt[] = [];
	const rimP: Pt[] = [];
	for (let i = 0; i < n; i++) {
		const a = (i / n) * Math.PI * 2;
		base.push(project(Math.cos(a) * rb, Math.sin(a) * rb, zb, view).p);
		const k = fine ? 1 + 0.06 * Math.cos(7 * a) : 1;
		const p = project(Math.cos(a) * rr * k, Math.sin(a) * rr * k, zb + height, view).p;
		rim.push(p);
		rimP.push(p);
	}
	const c = project(0, 0, zb + height, view).p;
	const inner = rim.map((p): Pt => [c[0] + (p[0] - c[0]) * 0.68, c[1] + (p[1] - c[1]) * 0.68]);
	const edge: ColorKey = 'yellow-edge';
	const shapes: Shape[] = [
		{ path: blob(hull([...base, ...rim]), 0.9), role: 'body', color: 'yellow', edge, w },
	];
	if (fine) {
		// 杯壁上的纵纹：只画朝向观看者的那一半。
		const front: Pt[][] = [];
		for (let i = 0; i < n; i += 2) {
			if (Math.sin((i / n) * Math.PI * 2) > 0.1) front.push([base[i] as Pt, rim[i] as Pt]);
		}
		if (front.length) shapes.push({ path: strokes(front), role: 'vein', color: edge, w: w * 0.45 });
	}
	shapes.push(
		{ path: blob(rimP, 0.9), role: 'body', color: v.rim, edge, w },
		{ path: blob(inner, 0.9), role: 'tint', color: 'yellow-deep' },
	);
	return shapes;
}

/**
 * 一朵水仙。L 是花被片的长；detail 1 是小枝与伞里的小花，2 是题头的大花。
 * 轴朝上（-y），花托在原点，放进画面时再转向。
 */
function flowerDef(
	key: string,
	v: Narcissus,
	L: number,
	detail: 0 | 1 | 2,
	tilt: number,
	rng: Rng,
): Def {
	const w = 0.8;
	const points = detail === 2 ? 4 : detail === 1 ? 3 : 2;
	const tepal = (len: number, wid: number) => ({
		length: len,
		width: wid,
		widest: 0.52,
		fullness: 0.58,
		base: 0.2,
		tip: 'point' as const,
		points,
	});
	const colors = {
		body: 'white' as const,
		edge: 'white-edge' as const,
		tint: 'white-deep' as const,
		vein: 'white-deep' as const,
	};
	const rings: FlowerSpec['rings'] = [
		{
			n: 3,
			form: tepal(L, L * 0.78),
			lift: 0.02,
			curl: -0.06,
			cup: 0.12,
			r0: L * 0.04,
			jitter: 0.25,
			colors,
			...(detail === 0 ? {} : { tint: { region: 'root' as const, amount: 0.4, opacity: 0.7 } }),
			...(detail === 2 ? { veins: 2 } : {}),
			w,
		},
		{
			n: 3,
			form: tepal(L * 0.96, L * 0.74),
			lift: 0.04,
			curl: -0.06,
			cup: 0.12,
			r0: L * 0.04,
			z0: L * 0.02,
			phase: 0.5,
			jitter: 0.25,
			colors,
			...(detail === 0 ? {} : { tint: { region: 'root' as const, amount: 0.4, opacity: 0.7 } }),
			...(detail === 2 ? { veins: 2 } : {}),
			w,
		},
	];
	const view = { tilt, turn: 0 };
	const shapes = [...buildFlower({ rings }, view, rng).shapes, ...cupShapes(v, L, view, detail, w)];
	if (v.double) {
		// 重瓣：杯口被两圈皱瓣盖住，黄的在里、白的在外。
		const ruffle = (
			n: number,
			len: number,
			wid: number,
			lift: number,
			phase: number,
			body: ColorKey,
			shade = true,
		) => ({
			n,
			form: {
				length: len,
				width: wid,
				widest: 0.5,
				fullness: 0.7,
				base: 0.25,
				tip: 'round' as const,
				points: 2,
			},
			lift,
			curl: -0.15,
			r0: L * 0.03,
			z0: L * 0.14,
			phase,
			jitter: 0.5,
			colors: { body, edge: 'yellow-edge' as const, tint: 'yellow-deep' as const },
			...(shade ? { tint: { region: 'root' as const, amount: 0.5, opacity: 0.8 } } : {}),
			w,
		});
		shapes.push(
			...buildFlower(
				{
					rings:
						detail === 2
							? [
									ruffle(5, L * 0.5, L * 0.32, 0.3, 0, 'white'),
									ruffle(4, L * 0.36, L * 0.28, 0.5, 0.3, 'yellow', false),
								]
							: [ruffle(detail === 1 ? 3 : 3, L * 0.42, L * 0.3, 0.4, 0, 'yellow', false)],
				},
				view,
				rng,
			).shapes,
		);
	}
	return makeDef(key, shapes);
}

/** 花苞：包在苞里、尖尖的一粒，底部带一点绿。轴朝上，底端在原点。 */
const budDef = (b: number, w: number): Def =>
	makeDef('b', [
		{
			path: blob([
				[-b * 0.2, 0],
				[-b * 0.3, -b * 0.4],
				[-b * 0.12, -b * 0.82],
				[0, -b * 1.05],
				[b * 0.14, -b * 0.8],
				[b * 0.3, -b * 0.4],
				[b * 0.2, 0],
			]),
			role: 'body',
			color: 'white',
			edge: 'white-edge',
			w,
		},
		{
			path: blob([
				[-b * 0.24, 0],
				[-b * 0.27, -b * 0.3],
				[0, -b * 0.4],
				[b * 0.27, -b * 0.3],
				[b * 0.24, 0],
			]),
			role: 'tint',
			color: 'calyx-green',
			opacity: 0.55,
		},
		{
			path: strokes([
				[
					[0, -b * 0.2],
					[0, -b * 0.95],
				],
			]),
			role: 'vein',
			color: 'white-edge',
			w: w * 0.5,
		},
	]);

/**
 * 带状叶：从 base 抽出，沿 angle（从竖直起算，正为朝 side 一侧）斜上伸，越往梢越弯向外侧，
 * 宽度在近基部最大、向梢慢慢收细，梢头钝。bend 是梢头比基部多转的角度，fold 为真时梢头翻过来露出叶背。
 */
interface Blade {
	base: Pt;
	angle: number;
	len: number;
	wid: number;
	bend: number;
	fold: boolean;
	side: Side;
	z: number;
	step: number;
}

function blade(scene: Scene, o: Blade, rng: Rng): void {
	const n = o.wid > 20 ? 6 : 5;
	const spine: Pt[] = [o.base];
	for (let i = 0; i < n; i++) {
		const t = (i + 0.5) / n;
		const a = o.side * (o.angle + o.bend * t ** 1.5) - Math.PI / 2;
		const p = spine[i] as Pt;
		const step = (o.len / n) * rng.range(0.96, 1.04);
		spine.push([p[0] + Math.cos(a) * step, p[1] + Math.sin(a) * step]);
	}
	const ws = spine.map((_, i) => {
		const t = i / n;
		return (
			o.wid *
			(t < 0.12 ? 0.55 + (t / 0.12) * 0.45 : t < 0.5 ? 1 : 1 - 0.86 * ((t - 0.5) / 0.5) ** 1.5)
		);
	});
	// 两缘的点，叶脉与分染都沿它们走。
	const edgeAt = (side: number, from: number, to: number): Pt[] => {
		const out: Pt[] = [];
		for (let i = from; i <= to; i++) {
			const a = spine[Math.max(0, i - 1)] as Pt;
			const b = spine[Math.min(n, i + 1)] as Pt;
			const d = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
			const k = ((ws[i] ?? 0) / 2) * side;
			const p = spine[i] as Pt;
			out.push([p[0] - ((b[1] - a[1]) / d) * k, p[1] + ((b[0] - a[0]) / d) * k]);
		}
		return out;
	};
	const w = o.wid > 10 ? 0.9 : 1;
	const small = o.wid <= 20;
	const shapes: Shape[] = [
		{
			path: taper(spine, ws, { tension: 1, flatStart: true, tip: 0.8 }),
			role: 'body',
			color: 'leaf',
			edge: 'leaf-edge',
			w,
		},
		// 阴阳：一侧染深。
		{
			path: blob([...edgeAt(1, 1, n - 1), ...spine.slice(1, n).reverse()], 0.8),
			role: 'tint',
			color: 'leaf-deep',
			opacity: 0.6,
		},
	];
	// 中间一道浅沟；小图里太细，省掉。
	if (!small)
		shapes.push({
			path: strokes([spine.slice(1, n - 1)]),
			role: 'vein',
			color: 'vein',
			w: w * 0.5,
		});
	if (o.fold && !small) {
		// 梢头拧了半圈，一侧翻出叶背。
		const from = Math.floor(n * 0.6);
		shapes.push({
			path: blob([...edgeAt(1, from, n - 1), ...spine.slice(from, n).reverse()], 0.8),
			role: 'tint',
			color: 'leaf-back',
		});
	}
	scene.add({ kind: 'leaf', step: o.step, origin: o.base, z: o.z, shapes });
}

/**
 * 鳞茎：半个圆球露在下缘，颈部收细，褐色的外皮上有几道纵纹；根是几缕白线，贴着下缘向两侧散开。
 * 切口压在画框底边上，看起来是从画外长上来的。
 */
function bulb(scene: Scene, c: Pt, r: number, H: number, rng: Rng): void {
	const clamp = (p: Pt): Pt => [p[0], Math.min(H, p[1])];
	const body = blob(
		[
			[c[0] - r, H],
			[c[0] - r * 1.04, H - r * 0.5],
			[c[0] - r * 0.66, H - r * 1.0],
			[c[0] - r * 0.2, H - r * 1.35],
			[c[0] + r * 0.2, H - r * 1.35],
			[c[0] + r * 0.66, H - r * 1.0],
			[c[0] + r * 1.04, H - r * 0.5],
			[c[0] + r, H],
		],
		0.9,
	).map(clamp);
	const roots: Pt[][] = [];
	for (let i = 0; i < 4; i++) {
		const side = i % 2 ? 1 : -1;
		const x0 = c[0] + side * r * rng.range(0.15, 0.85);
		const reach = r * rng.range(0.9, 1.9) * side;
		roots.push([
			[x0, H - 1],
			[x0 + reach * 0.5, H - r * rng.range(0.15, 0.3)],
			[x0 + reach, H - r * rng.range(0.02, 0.12)],
		]);
	}
	scene.add({
		kind: 'branch',
		step: 0,
		origin: c,
		z: 0,
		entry: true,
		shapes: [
			{ path: body, role: 'body', color: 'calyx', w: 1.4 },
			{
				path: strokes(
					[-0.45, 0, 0.45].map((k): Pt[] => [
						[c[0] + k * r * 1.5, H - 1],
						[c[0] + k * r * 1.3, H - r * 0.7],
						[c[0] + k * r * 0.55, H - r * 1.2],
					]),
				),
				role: 'vein',
				color: 'yellow-deep',
				w: 0.7,
			},
			{ path: strokes(roots), role: 'vein', color: 'white-edge', w: 1.1 },
		],
	});
}

/** 苞：花葶顶上的一片干膜质的鞘，从 at 往下包住葶，往上露出一个尖。dir 是葶在这里的方向（朝上）。 */
function spathe(scene: Scene, at: Pt, dir: Pt, len: number, wid: number, step: number): void {
	const nx = -dir[1];
	const ny = dir[0];
	const P = (along: number, across: number): Pt => [
		at[0] + dir[0] * along * len + nx * across * wid,
		at[1] + dir[1] * along * len + ny * across * wid,
	];
	scene.add({
		kind: 'bud',
		step,
		origin: at,
		z: 1,
		shapes: [
			{
				path: blob(
					[
						P(-1, -0.15),
						P(-0.7, -0.7),
						P(-0.2, -0.85),
						P(0.18, -0.4),
						P(0.3, 0.1),
						P(0.0, 0.7),
						P(-0.55, 0.9),
						P(-1, 0.3),
					],
					0.9,
				),
				role: 'body',
				color: 'filament',
				edge: 'white-edge',
				w: 0.9,
			},
			{
				path: strokes([[P(-0.9, 0.1), P(-0.4, 0.2), P(0.18, -0.05)]]),
				role: 'vein',
				color: 'white-edge',
				w: 0.5,
			},
		],
	});
}

/** 梗：从苞里 from 伸到花托 to，微弯。压在苞与花的后面。 */
function pedicel(scene: Scene, from: Pt, to: Pt, w: number, step: number): void {
	const mid: Pt = [
		(from[0] + to[0]) / 2 + (to[1] - from[1]) * 0.06,
		(from[1] + to[1]) / 2 - (to[0] - from[0]) * 0.06,
	];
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

/** 伞里已经放下的花（圆心与半径），后来的花不能压上去。 */
interface Taken {
	c: Pt;
	r: number;
}

/**
 * 伞形花序里的一朵（或一个花苞）：从苞口 mouth 出发，朝 a（从竖直起算，正为朝 s 一侧）的方向伸出一根梗，
 * 梗头是花。往外推到不与已有的花相叠为止；整朵都要落在画框里。
 */
function umbelFlower(
	ctx: Ctx,
	mouth: Pt,
	s: Side,
	taken: Taken[],
	o: {
		def: Def;
		scale: number;
		a: number;
		reach: number;
		droop: number;
		step: number;
		z: number;
		kind: 'flower' | 'bud';
		w: number;
		/** 与别的花保持的距离，按两个半径之和的比例。 */
		gap?: number;
	},
	rng: Rng,
): void {
	const { scene, W } = ctx;
	const r = o.kind === 'flower' ? o.def.r * o.scale : o.def.r * o.scale * 0.6;
	const room = ctx.format === 'spray' ? 12 : 4;
	let reach = o.reach;
	let c: Pt = mouth;
	for (let i = 0; i < 24; i++) {
		c = [
			Math.min(W - room - r, Math.max(room + r, mouth[0] + s * Math.sin(o.a) * reach)),
			Math.max(room + r, mouth[1] - Math.cos(o.a) * reach),
		];
		if (taken.every((t) => Math.hypot(t.c[0] - c[0], t.c[1] - c[1]) >= (t.r + r) * (o.gap ?? 0.92)))
			break;
		reach += 4;
	}
	taken.push({ c, r });
	pedicel(scene, mouth, c, o.w, o.step - 0.5);
	const rot = s * (o.a + o.droop);
	scene.add({
		kind: o.kind,
		step: o.step,
		origin: c,
		z: o.z,
		uses: [
			{
				def: o.def,
				at: c,
				rot: o.kind === 'bud' ? s * o.a : rot,
				scale: o.scale,
				...(o.kind === 'flower' && rng.chance(0.5) ? { flip: true } : {}),
			},
		],
	});
}

function spray(ctx: Ctx, v: Narcissus): Pt {
	const { scene, rng, W, H } = ctx;
	const tall = ctx.aspect === 'tall';
	const wide = ctx.aspect === 'wide';
	const k = (Math.min(W, H) / 400) * (tall ? 1.12 : 1);
	const s: Side = rng.chance(0.65) ? 1 : -1;
	const mx = (x: number) => (s > 0 ? x : 1 - x) * W;
	const at = (lo: number, hi: number) => rng.range(lo, hi);
	const A: Pt = [mx(wide ? at(0.3, 0.36) : at(0.38, 0.46)), H];
	const r = 27 * k;
	const neck: Pt = [A[0], H - r * 1.25];
	const T: Pt = [
		A[0] + s * W * (wide ? at(0.03, 0.12) : at(0.0, 0.1)),
		H * (tall ? at(0.32, 0.42) : at(0.38, 0.5)),
	];

	// 叶：从颈部抽出，外侧的长而弯，中间的竖，一片压在花葶前面。
	const lenBase = H * (tall ? 0.56 : wide ? 0.78 : 0.7);
	const wid = 33 * k;
	const blades: [Side, number, number, number, number, boolean, number][] = [
		[-s as Side, at(0.42, 0.55), 0.9, at(0.5, 0.75), -1, true, -3],
		[-s as Side, at(0.16, 0.26), 1.04, at(0.4, 0.6), 1, false, -2],
		[s, at(0.36, 0.5), 0.86, at(0.5, 0.75), 1, rng.chance(0.4), -3],
		[s, at(0.05, 0.13), 1.02, at(0.35, 0.5), 1, false, -2],
		[-s as Side, at(0.0, 0.08), 0.74, at(0.4, 0.6), 1, false, 1],
	];
	blades.forEach(([side, angle, lenK, bend, , fold, z], i) => {
		blade(
			scene,
			{
				base: [neck[0] + (i - 2) * 3.5 * k, neck[1] + r * 0.2],
				angle,
				len: lenBase * lenK * at(0.86, 1.1),
				wid: wid * (z > 0 ? 0.88 : 1) * at(0.76, 1.1),
				bend,
				fold,
				side,
				z,
				step: 1 + i * 0.4,
			},
			rng.fork(`blade${i}`),
		);
	});

	const main = stem(scene, A, T, 7.5 * k, 0, rng, { entry: { W, H }, w: 1.4, arc: -s * 0.02 });
	bulb(scene, A, r, H, rng.fork('bulb'));
	const dir = main.at(1).dir;
	spathe(scene, T, dir, 36 * k, 13 * k, 8);
	const mouth: Pt = [T[0] + dir[0] * 9 * k, T[1] + dir[1] * 9 * k];

	const focal = flowerDef('fa', v, 62 * k, 2, at(0.5, 0.65), rng.fork('focal'));
	const side = flowerDef('fb', v, 48 * k, 1, at(0.85, 1.05), rng.fork('side'));
	const bud = budDef(32 * k, 0.8);
	const taken: Taken[] = [];
	const w = 2.2 * k;
	umbelFlower(
		ctx,
		mouth,
		s,
		taken,
		{
			def: focal,
			scale: 1,
			a: at(0.55, 1.15),
			reach: 80 * k,
			droop: 0.35,
			step: 14,
			z: 3,
			kind: 'flower',
			w,
		},
		rng,
	);
	// 其余的花散在主花两侧：各取一段角度，有的高举、有的垂向外侧。
	const bands: [number, number][] = [
		[-0.3, 0.1],
		[0.3, 0.6],
		[1.2, 1.6],
		[-0.15, 0.3],
	];
	for (let i = bands.length - 1; i > 0; i--) {
		const j = rng.int(0, i);
		[bands[i], bands[j]] = [bands[j] as [number, number], bands[i] as [number, number]];
	}
	const count = tall ? 2 : rng.int(2, 3);
	bands.slice(0, count).forEach(([lo, hi], i) => {
		umbelFlower(
			ctx,
			mouth,
			s,
			taken,
			{
				def: side,
				scale: at(0.7, 0.95),
				a: at(lo, hi),
				reach: at(62, 84) * k,
				droop: at(0.25, 0.5),
				step: 11 + i,
				z: 2,
				kind: 'flower',
				w,
			},
			rng,
		);
	});
	for (const [a, scale, step] of [
		[at(-0.55, -0.4), 0.9, 10],
		[at(0.1, 0.22), 0.7, 9],
	] as const) {
		umbelFlower(
			ctx,
			mouth,
			s,
			taken,
			{ def: bud, scale, a, reach: 52 * k, droop: 0, step, z: 2, kind: 'bud', w: 1.8 * k },
			rng,
		);
	}
	return A;
}

function sprig(ctx: Ctx, v: Narcissus): Pt {
	const { scene, rng } = ctx;
	const s: Side = rng.chance(0.65) ? 1 : -1;
	const A: Pt = [s > 0 ? rng.range(36, 48) : rng.range(72, 84), 120];
	const r = 8;
	const neck: Pt = [A[0], 120 - r * 1.25];
	const T: Pt = [A[0] + s * rng.range(4, 12), rng.range(40, 52)];
	const specs: [Side, number, number, number, boolean, number][] = [
		[-s as Side, rng.range(0.4, 0.6), 0.9, 0.5, false, -3],
		[s, rng.range(0.2, 0.42), 1, 0.45, false, -2],
	];
	specs.forEach(([side, angle, lenK, bend, fold, z], i) => {
		blade(
			scene,
			{
				base: [neck[0] + (i - 1) * 2, neck[1] + 2],
				angle,
				len: 74 * lenK * rng.range(0.94, 1.06),
				wid: 13,
				bend,
				fold,
				side,
				z,
				step: 1 + i * 0.4,
			},
			rng.fork(`blade${i}`),
		);
	});
	const main = stem(scene, A, T, 3.6, 0, rng, {
		entry: { W: 120, H: 120 },
		w: 1.3,
		arc: -s * 0.02,
	});
	bulb(scene, A, r, 120, rng.fork('bulb'));
	const dir = main.at(1).dir;
	spathe(scene, T, dir, 15, 5.5, 8);
	const mouth: Pt = [T[0] + dir[0] * 4.5, T[1] + dir[1] * 4.5];
	const taken: Taken[] = [];
	const flower = flowerDef('f', v, 18, 0, rng.range(0.6, 0.9), rng.fork('flower'));
	umbelFlower(
		ctx,
		mouth,
		s,
		taken,
		{
			def: flower,
			scale: 1,
			a: rng.range(0.7, 1.0),
			reach: 20,
			droop: 0.35,
			step: 12,
			z: 3,
			kind: 'flower',
			w: 1.4,
		},
		rng,
	);
	umbelFlower(
		ctx,
		mouth,
		s,
		taken,
		{
			def: budDef(12, 0.9),
			scale: 1,
			a: rng.range(-0.5, -0.3),
			reach: 16,
			droop: 0,
			step: 10,
			z: 2,
			kind: 'bud',
			w: 1.1,
		},
		rng,
	);
	return A;
}

/**
 * 单朵小图：32 像素里分不出两轮花被，改画一枚六角的星，中间一圈黄杯，杯口深色。
 */
function bloom(ctx: Ctx, v: Narcissus): Pt {
	// 六片宽瓣：瓣尖、两肩与瓣间的凹口，肩宽一些，免得像一颗尖刺的星。
	const star = (R: number, phase: number): Pt[] => {
		const pts: Pt[] = [];
		for (let i = 0; i < 6; i++) {
			const a = ((i + phase) / 6) * Math.PI * 2 - Math.PI / 2;
			for (const [da, k] of [
				[-0.26, 0.7],
				[0, 1],
				[0.26, 0.7],
				[0.52, 0.46],
			] as const)
				pts.push([Math.cos(a + da) * R * k, Math.sin(a + da) * R * k]);
		}
		return pts;
	};
	const ring = (R: number): Pt[] =>
		Array.from(
			{ length: 6 },
			(_, i): Pt => [Math.cos((i / 6) * Math.PI * 2) * R, Math.sin((i / 6) * Math.PI * 2) * R],
		);
	const shapes: Shape[] = [
		{ path: blob(star(14.6, 0.5), 0.8), role: 'body', color: 'white', edge: 'white-edge', w: 0.9 },
		{ path: blob(star(14, 0), 0.8), role: 'body', color: 'white', edge: 'white-edge', w: 0.9 },
		{ path: blob(ring(6), 1), role: 'body', color: 'yellow', edge: 'yellow-edge', w: 0.9 },
		{ path: blob(ring(4.4), 1), role: 'body', color: v.rim, edge: 'yellow-edge', w: 0.6 },
		{ path: blob(ring(2.8), 1), role: 'tint', color: 'yellow-deep' },
	];
	const def: Def = { key: 'f', shapes, r: 15 };
	ctx.scene.add({
		kind: 'flower',
		step: 0,
		origin: [16, 16],
		z: 0,
		uses: [{ def, at: [16, 16], rot: ctx.rng.range(0, 1) }],
	});
	return [16, 16];
}

export const shuixian: Species<Narcissus> = {
	variety(rng) {
		let x = rng();
		for (const kind of kinds) {
			x -= kind.weight;
			if (x < 0) return { label: kind.label, rim: kind.rim, double: kind.double };
		}
		return { label: '金盏银台', rim: 'yellow', double: false };
	},
	spray,
	sprig,
	bloom,
};
