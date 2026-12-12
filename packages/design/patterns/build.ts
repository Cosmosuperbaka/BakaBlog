/** 重新生成 patterns/assets 下的全部蒙版素材：`node packages/design/patterns/build.ts`。 */

import { mkdir, readdir, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { listAssets } from './assets.ts';

const dir = join(import.meta.dirname, 'assets');
await mkdir(dir, { recursive: true });
const assets = listAssets();
const keep = new Set(assets.map((asset) => asset.file));
// 清单里已经没有的旧素材一并删掉，免得留下没人引用的文件。
for (const file of await readdir(dir)) {
	if (file.endsWith('.svg') && !keep.has(file)) await rm(join(dir, file));
}
for (const asset of assets) {
	const svg = asset.render();
	await writeFile(join(dir, asset.file), svg);
	console.log(`${asset.file}\t${svg.length} 字节`);
}
