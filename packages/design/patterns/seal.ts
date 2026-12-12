/**
 * 朱印的印面：钤出来的印，边缘有残破与缺口，角被磨圆，印泥薄的地方透出纸来（成簇的小白点）。
 * 印面按外形分三张：一个字的方印、两个字的竖印、三四个字或按钮用的横印。
 * 字由页面用宋体排，这里只管印面。
 */

import { createRng, type Rng } from '../seed.ts';
import { type Drawing, escapeXml, num } from '../svg.ts';
import { maskSvg, type Pt, polygon } from './geom.ts';
import { shard } from './leaf.ts';

export type SealShape = 'square' | 'tall' | 'wide';

export const SEAL: Record<SealShape, { width: number; height: number }> = {
	square: { width: 100, height: 100 },
	tall: { width: 100, height: 180 },
	wide: { width: 280, height: 100 },
};

/** 印框留给残破的余量：外缘最多往外鼓这么多。 */
const MARGIN = 2.5;

/** 印面的外缘：沿圆角矩形走一圈，逐点抖动，偶尔咬进去一个缺口。 */
function outline(rng: Rng, width: number, height: number): Pt[] {
	const x0 = MARGIN;
	const y0 = MARGIN;
	const x1 = width - MARGIN;
	const y1 = height - MARGIN;
	const r = rng.range(4, 8);
	const path: Pt[] = [];
	const corner = (cx: number, cy: number, start: number) => {
		// 角被磨得不一样圆：每个角的半径各取一次。
		const rr = r * rng.range(0.6, 1.6);
		for (let i = 0; i <= 3; i++) {
			const a = start + (i / 3) * (Math.PI / 2);
			path.push([cx + Math.cos(a) * rr, cy + Math.sin(a) * rr]);
		}
	};
	const edge = (ax: number, ay: number, bx: number, by: number) => {
		const len = Math.hypot(bx - ax, by - ay);
		const steps = Math.max(2, Math.round(len / 6));
		const nx = (by - ay) / len;
		const ny = -(bx - ax) / len;
		let bite = 0;
		for (let i = 1; i < steps; i++) {
			const t = i / steps;
			let d = rng.range(-0.6, 0.6);
			if (bite > 0) {
				d -= rng.range(1.2, 2.8);
				bite--;
			} else if (rng.chance(0.1)) {
				bite = rng.int(1, 2);
				d -= rng.range(1.6, 3.4);
			}
			path.push([ax + (bx - ax) * t + nx * d, ay + (by - ay) * t + ny * d]);
		}
	};
	corner(x1 - r, y0 + r, -Math.PI / 2);
	edge(x1, y0 + r, x1, y1 - r);
	corner(x1 - r, y1 - r, 0);
	edge(x1 - r, y1, x0 + r, y1);
	corner(x0 + r, y1 - r, Math.PI / 2);
	edge(x0, y1 - r, x0, y0 + r);
	corner(x0 + r, y0 + r, Math.PI);
	edge(x0 + r, y0, x1 - r, y0);
	return path;
}

/** 印泥薄处透出的纸：成簇的小白点，靠边的地方更多。用 evenodd 在印面上挖洞。 */
function specks(rng: Rng, width: number, height: number): Pt[][] {
	const holes: Pt[][] = [];
	const clusters = Math.round((width * height) / 1500);
	for (let c = 0; c < clusters; c++) {
		const nearEdge = rng.chance(0.6);
		const cx = nearEdge
			? rng.pick([rng.range(6, 14), rng.range(width - 14, width - 6), rng.range(8, width - 8)])
			: rng.range(12, width - 12);
		const cy = nearEdge
			? rng.pick([rng.range(6, 14), rng.range(height - 14, height - 6), rng.range(8, height - 8)])
			: rng.range(12, height - 12);
		const n = rng.int(2, 6);
		for (let i = 0; i < n; i++) {
			const x = cx + rng.range(-9, 9);
			const y = cy + rng.range(-9, 9);
			if (x < 7 || y < 7 || x > width - 7 || y > height - 7) continue;
			holes.push(shard(rng, x, y, rng.range(1.3, 3.4), rng.int(4, 6)));
		}
	}
	return holes;
}

export interface SealFace {
	width: number;
	height: number;
	outline: Pt[];
	holes: Pt[][];
}

export function sealFace(shape: SealShape, seed = `seal:${shape}`): SealFace {
	const { width, height } = SEAL[shape];
	const rng = createRng(seed);
	return {
		width,
		height,
		outline: outline(rng.fork('edge'), width, height),
		holes: specks(rng.fork('specks'), width, height),
	};
}

/** 阳文边框的宽度（印面坐标）。patterns.css 里 --yang 的挖法与它一致。 */
export function yangBorder(face: SealFace): number {
	return Math.min(face.width, face.height) * 0.11 + MARGIN;
}

function faceD(face: SealFace, keep: (hole: Pt[]) => boolean = () => true): string {
	return [face.outline, ...face.holes.filter(keep)].map(polygon).join('');
}

/** 印面蒙版素材。 */
export function sealMask(shape: SealShape): string {
	const face = sealFace(shape);
	return maskSvg(face.width, face.height, `<path fill-rule="evenodd" d="${faceD(face)}"/>`, true);
}

/**
 * 分享图用的印面：写死朱砂的色值，不依赖外部样式。字由调用方另排在上面，
 * 阴文时字用纸色，阳文时 kind 取 'yang'，印面只剩一圈边框。
 */
export function sealArt(shape: SealShape, color: string, kind: 'yin' | 'yang' = 'yin'): Drawing {
	const face = sealFace(shape);
	const { width, height } = face;
	const fill = escapeXml(color);
	let d = faceD(face);
	if (kind === 'yang') {
		// 阳文：印面里挖掉一块，只留边框。挖掉的范围里不能再有白点，否则 evenodd 会把它们翻成朱色。
		const b = yangBorder(face);
		const outside = (hole: Pt[]) =>
			hole.every(
				([x, y]) => x < b - 0.5 || y < b - 0.5 || x > width - b + 0.5 || y > height - b + 0.5,
			);
		d = `${faceD(face, outside)}M${num(b)} ${num(b)}V${num(height - b)}H${num(width - b)}V${num(b)}z`;
	}
	const body = `<path fill="${fill}" fill-rule="evenodd" d="${d}"/>`;
	return {
		svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}">${body}</svg>`,
		width,
		height,
	};
}
