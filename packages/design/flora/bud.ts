/** 含苞的花：一粒瓣团、一道瓣缝、底下托着几片萼。轴朝上（-y），花托在原点。各花种共用。 */

import { strokes } from './flower.ts';
import { blob, type Pt } from './geom.ts';
import type { ColorKey } from './paint.ts';
import type { Shape } from './scene.ts';

export interface PearlOptions {
	/** 瓣团的半径。 */
	r: number;
	body: ColorKey;
	edge: ColorKey;
	tint: ColorKey;
	calyx: ColorKey;
	/** 勾线宽。 */
	w: number;
	/** 瓣团的高与宽之比：梅是圆珠（1），牡丹、荷是桃形（1.3 以上）。 */
	tall?: number;
	/** 萼片的长，按半径的比例；牡丹的萼大而包住半个花苞。 */
	sepal?: number;
}

export function pearl(o: PearlOptions): Shape[] {
	const { r, w } = o;
	const tall = o.tall ?? 1;
	const sepal = o.sepal ?? 0.62;
	const ball: Pt[] = [];
	for (let i = 0; i < 8; i++) {
		const a = (i / 8) * Math.PI * 2;
		const s = Math.sin(a);
		// 上半截拉长并收尖，成桃形。
		const top = s < 0 ? 1.1 * tall : 0.98;
		const pinch = s < 0 ? 1 - (tall - 1) * 0.35 * -s : 1;
		ball.push([Math.cos(a) * r * 0.94 * pinch, -r * 1.05 + s * r * top]);
	}
	const shapes: Shape[] = [
		{ path: blob(ball), role: 'body', color: o.body, edge: o.edge, w },
		{
			path: blob([
				[-r * 0.7, -r * 0.5],
				[0, -r * 0.05],
				[r * 0.7, -r * 0.5],
				[0, -r * 0.75],
			]),
			role: 'tint',
			color: o.tint,
		},
		{
			path: strokes([
				[
					[-r * 0.55, -r * 0.35],
					[-r * 0.2, -r * (0.25 + 1.1 * tall)],
					[r * 0.35, -r * (0.85 + 1.1 * tall)],
				],
			]),
			role: 'vein',
			color: o.edge,
			w: w * 0.6,
		},
	];
	for (const x of [-0.55, 0.55, 0]) {
		shapes.push({
			path: blob([
				[x * r - r * 0.34, r * 0.05],
				[x * r * 1.25, -r * sepal * (x === 0 ? 1.15 : 1)],
				[x * r + r * 0.34, r * 0.05],
				[x * r * 0.6, r * 0.3],
			]),
			role: 'body',
			color: o.calyx,
			w,
		});
	}
	return shapes;
}
