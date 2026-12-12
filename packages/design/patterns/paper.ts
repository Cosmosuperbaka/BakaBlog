/** 团扇与短册的素材：透过扇面看得见的扇骨，短册顶上的砂子。 */

import { createRng } from '../seed.ts';
import { dots } from './dust.ts';
import { maskSvg, type Pt, pair, polygon } from './geom.ts';

export const FAN_SIZE = 200;

/**
 * 团扇的扇骨：竹骨从扇柄顶上一点散开，伸到扇边。扇面糊纸，骨隐约透出来，
 * 所以素材只给形，透出几分由 CSS 定。
 */
export function fanRibs(count = 41): string {
	const c = FAN_SIZE / 2;
	const r = c - 1;
	// 散开的那一点在扇面圆的最下沿。
	const ox = c;
	const oy = c + r;
	let d = '';
	for (let i = 1; i < count; i++) {
		const phi = Math.PI * (i / count);
		const dx = -Math.cos(phi);
		const dy = -Math.sin(phi);
		// 从圆上一点出发的弦：另一端到起点的距离是 -2(o-c)·d。
		const t = -2 * ((ox - c) * dx + (oy - c) * dy);
		d += `M${ox} ${oy}l${pair(dx * t, dy * t)}`;
	}
	return maskSvg(
		FAN_SIZE,
		FAN_SIZE,
		`<path fill="none" stroke="#000" stroke-width=".7" d="${d}"/>`,
	);
}

export const TANZAKU_W = 120;
export const TANZAKU_H = 240;

/** 短册顶上的砂子：顶端最密，往下很快稀掉，夹着几片小切箔。 */
export function tanzakuSand(seed = 'tanzaku'): string {
	const rng = createRng(seed);
	const grains: { x: number; y: number; r: number }[] = [];
	for (let i = 0; i < 230; i++) {
		const y = TANZAKU_H * rng() ** 2.6;
		grains.push({
			x: rng.range(1, TANZAKU_W - 1),
			y: Math.max(1, y),
			r: rng.pick([0.8, 1.2, 1.8]),
		});
	}
	const cuts: Pt[][] = [];
	for (let i = 0; i < 9; i++) {
		const x = rng.range(6, TANZAKU_W - 6);
		const y = rng.range(3, 40) * rng.range(0.4, 1);
		const s = rng.range(1.6, 3.6);
		const a = rng.range(0, Math.PI / 2);
		const cx = Math.cos(a) * s;
		const sx = Math.sin(a) * s;
		cuts.push([
			[x, y],
			[x + cx, y + sx],
			[x + cx - sx, y + sx + cx],
			[x - sx, y + cx],
		]);
	}
	return maskSvg(
		TANZAKU_W,
		TANZAKU_H,
		`<path d="${cuts.map(polygon).join('')}"/>${dots(grains, [0.8, 1.2, 1.8], 0.9)}`,
	);
}
