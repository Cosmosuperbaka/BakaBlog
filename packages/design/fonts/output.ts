import { copyFile, mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { atomicFile } from '../atomic-file.ts';
import { type prepareFace, sweepCache } from './assets.ts';
import { faces } from './faces.ts';
import type { BuildOptions } from './index.ts';
import { defaultCache } from './sources.ts';

function quoted(value: string) {
	return `"${value.replace(/["\\\n\r\f]/gu, (c) => `\\${c.charCodeAt(0).toString(16)} `)}"`;
}

function rule(
	family: string,
	face: { weight: string | number; italic?: boolean },
	source: string,
	options: { range?: string | undefined; metrics?: boolean } = {},
) {
	const { range, metrics = true } = options;
	return [
		'@font-face {',
		`  font-family: ${quoted(family)};`,
		`  font-style: ${face.italic ? 'italic' : 'normal'};`,
		`  font-weight: ${face.weight};`,
		`  src: ${source};`,
		'  font-display: swap;',
		// 汉字与夹在其中的代码统一成一个字面框，行里混排才不会错位；单独使用的 Fraunces 保留原度量。
		...(metrics
			? ['  ascent-override: 88%;', '  descent-override: 12%;', '  line-gap-override: 0%;']
			: []),
		...(range ? [`  unicode-range: ${range};`] : []),
		'}',
	].join('\n');
}

export const fallbackCss = `${rule(
	'Baka Serif Fallback',
	{ weight: '400 900' },
	'local("Source Han Serif SC"), local("Noto Serif CJK SC"), local("Songti SC"), local("SimSun")',
)}\n`;

type Prepared = Awaited<ReturnType<typeof prepareFace>>;
export async function publisher(options: BuildOptions) {
	await sweepCache(options.cacheDir ?? defaultCache);
	const published = new Set<string>();
	const prefix = options.publicPath.replace(/([^/])$/, '$1/');
	await mkdir(options.outDir, { recursive: true });
	for (const file of new Set(faces.map((face) => face.licenseFile))) {
		await atomicFile(join(options.outDir, file), (tmp) =>
			copyFile(join(import.meta.dirname, 'licenses', file), tmp),
		);
	}
	return async (prepared: Prepared, asset: Prepared['assets'][number]) => {
		if (!published.has(asset.name)) {
			await atomicFile(join(options.outDir, asset.name), (tmp) =>
				copyFile(join(prepared.dir, asset.name), tmp),
			);
			published.add(asset.name);
		}
		const url = prefix + asset.name;
		const { family, weight, italic, whole, group } = prepared.face;
		const source = `url(${quoted(url)}) format("woff2")`;
		return {
			family,
			weight,
			italic,
			url,
			bytes: asset.bytes,
			rule: rule(family, { weight, italic }, source, {
				range: whole ? undefined : asset.range,
				metrics: group !== null,
			}),
		};
	};
}
