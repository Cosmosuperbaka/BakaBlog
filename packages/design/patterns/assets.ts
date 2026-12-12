/** 提交进仓库的蒙版素材清单：文件名与生成它的函数。build.ts 写出，测试逐个比对。 */

import { dust, SAND_H, SAND_W, sand } from './dust.ts';
import {
	CLOUD_H,
	CLOUD_W,
	LAY_GROUPS,
	LEAF_H,
	LEAF_W,
	leafCloud,
	leafLay,
	leafLight,
	leafShade,
	planLeaf,
} from './leaf.ts';
import { MIST, type MistKind, mist, mistCore } from './mist.ts';
import { fanRibs, tanzakuSand } from './paper.ts';
import { SEAL, type SealShape, sealMask } from './seal.ts';

export interface Asset {
	/** 相对 patterns/assets 的文件名。 */
	file: string;
	/** 平铺素材的周期；不平铺的素材不填。 */
	tile?: { width: number; height: number };
	render: () => string;
}

export function listAssets(): Asset[] {
	const plan = planLeaf();
	const leafTile = { width: LEAF_W, height: LEAF_H };
	return [
		{ file: 'leaf-shade.svg', tile: leafTile, render: () => leafShade(plan) },
		{ file: 'leaf-light.svg', tile: leafTile, render: () => leafLight(plan) },
		{
			file: 'leaf-cloud.svg',
			tile: { width: CLOUD_W, height: CLOUD_H },
			render: () => leafCloud(),
		},
		{ file: 'sand.svg', tile: { width: SAND_W, height: SAND_H }, render: () => sand() },
		{ file: 'dust.svg', render: () => dust() },
		...(Object.keys(MIST) as MistKind[]).flatMap((kind) => [
			{ file: `mist-${kind}.svg`, render: () => mist(kind) },
			{ file: `mist-${kind}-core.svg`, render: () => mistCore(kind) },
		]),
		...(Object.keys(SEAL) as SealShape[]).map((shape) => ({
			file: `seal-${shape}.svg`,
			render: () => sealMask(shape),
		})),
		{ file: 'fan-ribs.svg', render: () => fanRibs() },
		{ file: 'tanzaku-sand.svg', render: () => tanzakuSand() },
		...Array.from({ length: LAY_GROUPS }, (_, i) => ({
			file: `leaf-lay-${i + 1}.svg`,
			tile: leafTile,
			render: () => leafLay(i, plan),
		})),
	];
}
