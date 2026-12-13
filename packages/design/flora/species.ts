/**
 * 花种表：十二个月各一种花。每种花一个文件（species/<名>.ts），在这里登记。
 * 还没有画法的花种只登记名字与月份，调用到时报错。
 */

import type { Rng } from '../seed.ts';
import type { Pt } from './geom.ts';
import type { Scene } from './scene.ts';
import { furong } from './species/furong.ts';
import { gui } from './species/gui.ts';
import { he } from './species/he.ts';
import { ju } from './species/ju.ts';
import { mei } from './species/mei.ts';
import { mudan } from './species/mudan.ts';
import { shancha } from './species/shancha.ts';
import { shiliu } from './species/shiliu.ts';
import { shuixian } from './species/shuixian.ts';
import { shukui } from './species/shukui.ts';
import { tao } from './species/tao.ts';
import { xing } from './species/xing.ts';

export type FloraFormat = 'spray' | 'sprig' | 'bloom';
export type FloraAspect = 'wide' | 'square' | 'tall';

/** 花种画一幅图时拿到的东西。 */
export interface Ctx {
	scene: Scene;
	/** 枝的走势、花的位置用这个随机源；品种的决定另走一路（见 Species.variety），两者互不干扰。 */
	rng: Rng;
	format: FloraFormat;
	aspect: FloraAspect;
	W: number;
	H: number;
}

export interface Variety {
	/** 品种的说法，例如「红梅」。同一组 month 与 seed，各种取景必须一样。 */
	label: string;
}

/** 一个花种的画法。三个取景各返回入画点：枝从这里伸进画框，悬停时整枝绕它轻轻一动。 */
export interface Species<V extends Variety = Variety> {
	variety(rng: Rng): V;
	spray(ctx: Ctx, v: V): Pt;
	sprig(ctx: Ctx, v: V): Pt;
	bloom(ctx: Ctx, v: V): Pt;
}

export interface Entry {
	month: number;
	name: string;
	draw?: Species;
}

// 泛型的品种类型在表里统一按 Variety 看待；每个花种只会拿到自己 variety() 给出的对象。
const as = <V extends Variety>(s: Species<V>) => s as unknown as Species;

export const table: readonly Entry[] = [
	{ month: 1, name: '梅', draw: as(mei) },
	{ month: 2, name: '杏', draw: as(xing) },
	{ month: 3, name: '桃', draw: as(tao) },
	{ month: 4, name: '牡丹', draw: as(mudan) },
	{ month: 5, name: '石榴', draw: as(shiliu) },
	{ month: 6, name: '荷', draw: as(he) },
	{ month: 7, name: '蜀葵', draw: as(shukui) },
	{ month: 8, name: '桂', draw: as(gui) },
	{ month: 9, name: '菊', draw: as(ju) },
	{ month: 10, name: '芙蓉', draw: as(furong) },
	{ month: 11, name: '山茶', draw: as(shancha) },
	{ month: 12, name: '水仙', draw: as(shuixian) },
];
