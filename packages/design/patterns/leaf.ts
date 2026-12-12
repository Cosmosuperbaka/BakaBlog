/**
 * 金箔地。按真实贴箔的顺序（自上而下、自左而右）铺方形箔片，后贴的压住先贴的一条边：
 * 搭叠处多一层所以略深，叫箔足；箔片之间只有很小的色差，偶尔有破口与补箔、细小的皱。
 *
 * 产出三张不带颜色的蒙版：暗部（叠 --leaf-deep）、亮部（叠 --leaf-hi）、大尺度的起伏，
 * 再加四张「贴箔」入场用的分组蒙版。页面底色就是 --leaf，三层叠出来的才是一面金地。
 */

import { createRng, type Rng } from '../seed.ts';
import { type Drawing, escapeXml, num, uid } from '../svg.ts';
import { alpha, type Box, maskSvg, type Pt, polygon, wrap, wrapOffsets } from './geom.ts';
import { type Palette, pick, type Scheme } from './palette.ts';

/** 箔片的行列数与平铺周期。周期取整数，无缝测试靠它逐点比对。 */
export const LEAF_COLS = 7;
export const LEAF_ROWS = 6;
export const LEAF_W = 616;
export const LEAF_H = 528;
/** 起伏层的周期与箔片周期互质，两层叠起来几乎看不出重复。 */
export const CLOUD_W = 1270;
export const CLOUD_H = 1090;
export const LAY_GROUPS = 4;

interface Foil {
	/** 箔片四角（左上、右上、右下、左下），已含压在前一片上的那条边。 */
	quad: Pt[];
	/** 左边与上边的箔足（L 形）：后贴的箔片压住前一片的部分。 */
	feet: Pt[];
	/** 箔足外缘，也就是上层箔片的切边：近看能看见的那条线。 */
	edge: Pt[];
	/** 色差：负数偏暗，正数偏亮。 */
	tone: number;
	/** 入场时这一片在第几批贴上。 */
	group: number;
}

interface Flaw {
	kind: 'tear' | 'patch' | 'wrinkle';
	points: Pt[];
}

export interface LeafPlan {
	foils: Foil[];
	flaws: Flaw[];
}

/** 把一段直边分成几截，中间的点略微抖动：箔是手撕手贴的，边不会是尺子画的直线。 */
function ragged(rng: Rng, a: Pt, b: Pt, steps: number, wobble: number): Pt[] {
	const out: Pt[] = [a];
	const nx = -(b[1] - a[1]);
	const ny = b[0] - a[0];
	const len = Math.hypot(nx, ny) || 1;
	for (let i = 1; i < steps; i++) {
		const t = i / steps + rng.range(-0.06, 0.06);
		const k = rng.range(-wobble, wobble) / len;
		out.push([a[0] + (b[0] - a[0]) * t + nx * k, a[1] + (b[1] - a[1]) * t + ny * k]);
	}
	out.push(b);
	return out;
}

/** 把总长 total 随机切成 n 份，每份在平均值上下 spread 之内。 */
function split(rng: Rng, n: number, total: number, spread: number): number[] {
	const raw = Array.from({ length: n }, () => 1 + rng.range(-spread, spread));
	const sum = raw.reduce((a, b) => a + b, 0);
	return raw.map((v) => (v / sum) * total);
}

/** 一块不规则的小多边形：破口、碎箔都用它。 */
export function shard(rng: Rng, cx: number, cy: number, r: number, sides: number): Pt[] {
	const start = rng.range(0, Math.PI * 2);
	return Array.from({ length: sides }, (_, i) => {
		const a = start + (i / sides) * Math.PI * 2 + rng.range(-0.35, 0.35);
		const rr = r * rng.range(0.45, 1.15);
		return [cx + Math.cos(a) * rr, cy + Math.sin(a) * rr] as const;
	});
}

export function planLeaf(seed = 'leaf'): LeafPlan {
	const rng = createRng(seed);
	const heights = split(rng.fork('rows'), LEAF_ROWS, LEAF_H, 0.07);
	const foils: Foil[] = [];
	const flaws: Flaw[] = [];
	const groups = createRng(`${seed}:lay`);
	let y = 0;
	for (let r = 0; r < LEAF_ROWS; r++) {
		const row = rng.fork(`row${r}`);
		const h = heights[r] as number;
		const widths = split(row, LEAF_COLS, LEAF_W, 0.08);
		// 每行整体错开一点，竖缝就不会上下贯通成棋盘。
		let x = row.range(-0.18, 0.18) * (LEAF_W / LEAF_COLS);
		for (let c = 0; c < LEAF_COLS; c++) {
			const w = widths[c] as number;
			const f = row.fork(`foil${c}`);
			const footL = f.range(1.2, 3);
			const footT = f.range(1.2, 3);
			const j = () => f.range(-0.9, 0.9);
			// 箔片自己的四角，左边与上边多出一条压在前一片上的箔足。
			const tl: Pt = [x - footL + j(), y - footT + j()];
			const tr: Pt = [x + w + j(), y - footT + j()];
			const br: Pt = [x + w + j(), y + h + j()];
			const bl: Pt = [x - footL + j(), y + h + j()];
			// 左边与上边连成一条折线：上层箔片的切边。
			const edge = [...ragged(f, bl, tl, 3, 0.8), ...ragged(f, tl, tr, 4, 0.8).slice(1)];
			const feet: Pt[] = [...edge, [x + w, y], [x, y], [x, y + h]];
			const tone = f.range(-1, 1) * f.range(0.3, 1);
			foils.push({
				quad: [tl, tr, br, bl],
				feet,
				edge,
				tone,
				group: groups.int(0, LAY_GROUPS - 1),
			});
			if (f.chance(0.07)) {
				// 破口多在箔片的边角：贴的时候那里最容易被刷子带破。
				const cx = x + w * f.pick([0.12, 0.88, f.range(0.2, 0.8)]);
				const cy = y + h * f.pick([0.1, 0.9, f.range(0.2, 0.8)]);
				flaws.push({ kind: 'tear', points: shard(f, cx, cy, f.range(2.5, 7), f.int(5, 8)) });
			}
			if (f.chance(0.06)) {
				const s = Math.min(w, h) * f.range(0.28, 0.45);
				const cx = x + w * f.range(0.3, 0.7);
				const cy = y + h * f.range(0.3, 0.7);
				const a = f.range(-0.08, 0.08);
				const corners: Pt[] = [
					[-s / 2, -s / 2],
					[s / 2, -s / 2],
					[s / 2, s / 2],
					[-s / 2, s / 2],
				];
				flaws.push({
					kind: 'patch',
					points: corners.map(([px, py]) => {
						const c2 = Math.cos(a);
						const s2 = Math.sin(a);
						return [cx + px * c2 - py * s2, cy + px * s2 + py * c2] as const;
					}),
				});
			}
			if (f.chance(0.22)) {
				const cx = x + w * f.range(0.15, 0.85);
				const cy = y + h * f.range(0.15, 0.85);
				const a = f.range(0, Math.PI);
				const len = f.range(8, 26);
				const dx = Math.cos(a) * len;
				const dy = Math.sin(a) * len;
				flaws.push({
					kind: 'wrinkle',
					points: [
						[cx - dx / 2, cy - dy / 2],
						[cx + f.range(-2, 2), cy + f.range(-2, 2)],
						[cx + dx / 2, cy + dy / 2],
					],
				});
			}
			x += w;
		}
		y += h;
	}
	return { foils, flaws };
}

/** 把同一透明度的多边形并成一条路径，省字节；越过画框的在对边再画一份。 */
function fills(groups: Map<string, Pt[][]>, extra: Record<string, string> = {}): string {
	let out = '';
	for (const [a, shapes] of [...groups].sort(([x], [y]) => x.localeCompare(y))) {
		const d = shapes
			.flatMap((s) => wrap(s, LEAF_W, LEAF_H))
			.map(polygon)
			.join('');
		if (d) out += `<path fill-opacity="${a}"${extra[a] ?? ''} d="${d}"/>`;
	}
	return out;
}

/** 折线（不闭合）也按环面复制，用描边画。 */
function lines(shapes: readonly Pt[][], width: number, opacity: number, ink: string): string {
	const d = shapes
		.flatMap((s) => wrap(s, LEAF_W, LEAF_H))
		.map((s) => polygon(s).slice(0, -1))
		.join('');
	return `<path fill="none" stroke="${ink}" stroke-opacity="${alpha(opacity)}" stroke-width="${width}" stroke-linejoin="round" d="${d}"/>`;
}

function bucket(map: Map<string, Pt[][]>, a: number, shape: Pt[]): void {
	const key = alpha(a);
	if (key === '0') return;
	const list = map.get(key) ?? [];
	list.push(shape);
	map.set(key, list);
}

/** 色差只分几档：档位少，路径能并得更多；差别本来就要小。 */
function step(value: number, levels: readonly number[]): number {
	let best = 0;
	for (const level of levels) if (Math.abs(level - value) < Math.abs(best - value)) best = level;
	return best;
}

/** 暗部：偏暗的箔片、箔足、切边、破口、皱与补箔的边。叠的颜色是 --leaf-deep。 */
export function leafShade(plan: LeafPlan = planLeaf()): string {
	return maskSvg(LEAF_W, LEAF_H, shadeBody(plan, '#000'));
}

function shadeBody(plan: LeafPlan, ink: string): string {
	const map = new Map<string, Pt[][]>();
	for (const foil of plan.foils) {
		if (foil.tone < 0) bucket(map, step(-foil.tone * 0.12, [0.03, 0.06, 0.09]), foil.quad);
		bucket(map, 0.1, foil.feet);
	}
	for (const flaw of plan.flaws) {
		if (flaw.kind === 'tear') bucket(map, 0.4, flaw.points);
	}
	const wrinkles = plan.flaws.filter((f) => f.kind === 'wrinkle').map((f) => f.points);
	const patches = plan.flaws
		.filter((f) => f.kind === 'patch')
		.map((f) => [...f.points, f.points[0] as Pt]);
	// 箔足连描边一起画：外缘是上层箔片的切边，内缘是透过薄箔看得见的下层箔边。
	return `${fills(map, { '.1': ` stroke="${ink}" stroke-opacity=".2" stroke-width=".6"` })}${lines([...wrinkles, ...patches], 0.5, 0.16, ink)}`;
}

/** 亮部：偏亮的箔片与补箔。叠的颜色是 --leaf-hi。 */
export function leafLight(plan: LeafPlan = planLeaf()): string {
	return maskSvg(LEAF_W, LEAF_H, lightBody(plan));
}

function lightBody(plan: LeafPlan): string {
	const map = new Map<string, Pt[][]>();
	for (const foil of plan.foils) {
		if (foil.tone > 0) bucket(map, step(foil.tone * 0.14, [0.04, 0.07, 0.1]), foil.quad);
	}
	for (const flaw of plan.flaws) {
		if (flaw.kind === 'patch') bucket(map, 0.06, flaw.points);
	}
	return fills(map);
}

interface Blob {
	cx: number;
	cy: number;
	rx: number;
	ry: number;
	a: number;
}

/** 起伏：几团很大、很淡的椭圆晕，像箔下的地子不平、刷箔时压得有轻有重。 */
export function planCloud(seed = 'leaf:cloud'): Blob[] {
	const rng = createRng(seed);
	return Array.from({ length: 14 }, () => ({
		cx: rng.range(0, CLOUD_W),
		cy: rng.range(0, CLOUD_H),
		rx: rng.range(220, 520),
		ry: rng.range(140, 340),
		a: rng.range(0.3, 1),
	}));
}

export function leafCloud(blobs: readonly Blob[] = planCloud()): string {
	return maskSvg(CLOUD_W, CLOUD_H, cloudBody(blobs, uid('leaf-cloud'), ''));
}

function cloudBody(blobs: readonly Blob[], id: string, color: string): string {
	const tint = color ? ` stop-color="${color}"` : '';
	let body = `<defs><radialGradient id="${id}"><stop offset="0"${tint} stop-opacity=".24"/><stop offset="1"${tint} stop-opacity="0"/></radialGradient></defs>`;
	for (const b of blobs) {
		const box: Box = { x0: b.cx - b.rx, y0: b.cy - b.ry, x1: b.cx + b.rx, y1: b.cy + b.ry };
		for (const [dx, dy] of wrapOffsets(box, CLOUD_W, CLOUD_H)) {
			body += `<ellipse fill="url(#${id})" fill-opacity="${alpha(b.a)}" cx="${num(b.cx + dx)}" cy="${num(b.cy + dy)}" rx="${num(b.rx)}" ry="${num(b.ry)}"/>`;
		}
	}
	return body;
}

/**
 * 「贴箔」入场的第 group 批：这一批箔片的位置画成实心，盖住底下的金地。
 * 四批遮罩按先后淡出，箔片就一批批地出现。每片略放大，相邻两批之间不露缝。
 */
export function leafLay(group: number, plan: LeafPlan = planLeaf()): string {
	const shapes = plan.foils
		.filter((f) => f.group === group)
		.map((f) => {
			const [tl, tr, br, bl] = f.quad as [Pt, Pt, Pt, Pt];
			return [
				[tl[0] - 1, tl[1] - 1],
				[tr[0] + 1, tr[1] - 1],
				[br[0] + 1, br[1] + 1],
				[bl[0] - 1, bl[1] + 1],
			] as Pt[];
		});
	return maskSvg(LEAF_W, LEAF_H, fills(new Map([['1', shapes]])).replace(' fill-opacity="1"', ''));
}

export interface LeafArtOptions {
	width: number;
	height: number;
	/** readPalette() 取出的颜色，用 leaf、leaf-deep、leaf-hi 三个。 */
	palette: Palette;
	scheme: Scheme;
	/** 箔片的缩放：分享图常常比页面上的首屏小，箔片跟着缩一点才像同一面屏风。 */
	scale?: number;
}

/**
 * 分享图用的金箔地：写死色值、不依赖外部样式的一整幅图，叠法与 patterns.css 的 .pt-leaf 一致。
 */
export function leafArt({ width, height, palette, scheme, scale = 1 }: LeafArtOptions): Drawing {
	const base = escapeXml(pick(palette, 'leaf'));
	const deep = escapeXml(pick(palette, 'leaf-deep'));
	const hi = escapeXml(pick(palette, 'leaf-hi'));
	const plan = planLeaf();
	const id = (part: string) => uid('leaf-art', part);
	// 与 --pt-leaf-sheen 一致：夜间银箔的亮部压淡。
	const sheen = scheme === 'dark' ? 0.28 : 1;
	const tile = (name: string, w: number, h: number, body: string) =>
		`<pattern id="${id(name)}" patternUnits="userSpaceOnUse" width="${w}" height="${h}" patternTransform="scale(${num(scale, 2)})">${body}</pattern>`;
	const defs =
		tile('shade', LEAF_W, LEAF_H, `<g fill="${deep}">${shadeBody(plan, deep)}</g>`) +
		tile('light', LEAF_W, LEAF_H, `<g fill="${hi}">${lightBody(plan)}</g>`) +
		tile('cloud-deep', CLOUD_W, CLOUD_H, cloudBody(planCloud(), id('blob-deep'), deep)) +
		tile(
			'cloud-hi',
			CLOUD_W,
			CLOUD_H,
			`<g transform="translate(${CLOUD_W / 2} ${num(CLOUD_W * 0.43)})">${cloudBody(planCloud(), id('blob-hi'), hi)}</g>`,
		) +
		`<radialGradient id="${id('dim')}" cx="1" cy="1" r="1.2"><stop offset="0" stop-color="${deep}" stop-opacity=".22"/><stop offset=".7" stop-color="${deep}" stop-opacity="0"/></radialGradient>` +
		`<radialGradient id="${id('glow')}" cx=".15" cy="0" r="1.1"><stop offset="0" stop-color="${hi}" stop-opacity=".5"/><stop offset=".65" stop-color="${hi}" stop-opacity="0"/></radialGradient>`;
	const rect = (fill: string, extra = '') =>
		`<rect width="${width}" height="${height}" fill="${fill}"${extra}/>`;
	const svg =
		`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}"><defs>${defs}</defs>` +
		rect(base) +
		rect(`url(#${id('shade')})`) +
		rect(`url(#${id('cloud-deep')})`) +
		rect(`url(#${id('dim')})`) +
		`<g opacity="${sheen}">${rect(`url(#${id('light')})`)}${rect(`url(#${id('cloud-hi')})`)}${rect(`url(#${id('glow')})`)}</g></svg>`;
	return { svg, width, height };
}
