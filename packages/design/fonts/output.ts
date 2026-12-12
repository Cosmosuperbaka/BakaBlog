import { copyFile, mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import type { prepareFace } from './assets.ts';
import { faces } from './faces.ts';
import type { BuildOptions } from './index.ts';
import { atomicFile } from './sources.ts';

function quoted(value: string) {
	return `"${value.replace(/["\\\n\r\f]/gu, (c) => `\\${c.charCodeAt(0).toString(16)} `)}"`;
}

function rule(family: string, weight: string, source: string, range?: string) {
	return [
		'@font-face {',
		`  font-family: ${quoted(family)};`,
		`  font-weight: ${weight};`,
		`  src: ${source};`,
		'  font-display: swap;',
		'  ascent-override: 88%;',
		'  descent-override: 12%;',
		'  line-gap-override: 0%;',
		...(range ? [`  unicode-range: ${range};`] : []),
		'}',
	].join('\n');
}

export const fallbackCss = [
	rule(
		'Baka Serif Fallback',
		'300 400',
		'local("SimSun"), local("Songti SC"), local("Noto Serif CJK SC")',
	),
	rule('Baka Kai Fallback', '400 500', 'local("KaiTi"), local("Kaiti SC"), local("STKaiti")'),
]
	.join('\n\n')
	.concat('\n');

type Prepared = Awaited<ReturnType<typeof prepareFace>>;
export async function publisher(options: BuildOptions) {
	const published = new Set<string>();
	const prefix = options.publicPath.replace(/([^/])$/, '$1/');
	await mkdir(options.outDir, { recursive: true });
	for (const file of new Set(faces.map((face) => face.licenseFile))) {
		await atomicFile(join(options.outDir, file), (tmp) =>
			copyFile(join(import.meta.dirname, 'licenses', file), tmp),
		);
	}
	return async (prepared: Prepared, asset: Prepared['assets'][number], family: string) => {
		if (!published.has(asset.name)) {
			await atomicFile(join(options.outDir, asset.name), (tmp) =>
				copyFile(join(prepared.dir, asset.name), tmp),
			);
			published.add(asset.name);
		}
		const url = prefix + asset.name;
		const weight = prepared.face.weight;
		return {
			family,
			weight,
			url,
			bytes: asset.bytes,
			rule: rule(family, String(weight), `url(${quoted(url)}) format("woff2")`, asset.range),
		};
	};
}
