import { copyFileSync, existsSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { faces, readSfnt } from '@bakablog/design/fonts';
import { Resvg } from '@resvg/resvg-js';
import satori from 'satori';
import { urls } from '../src/data/urls.ts';
import type { SiteData } from '../src/data/views.ts';
import { drawCard } from './card.ts';
import { cache, digest, output, save } from './files.ts';

/** 分享图用到的三个字面：正文宋体、最重一档宋体、站名的 Fraunces 斜体。 */
const used = faces.filter(
	(face) => face.id === 'serif-400' || face.id === 'serif-900' || face.id === 'fraunces-900i',
);

export async function publishCards({ site, posts }: SiteData) {
	const fonts = await Promise.all(
		used.map(async (face) => ({
			name: face.family,
			weight: face.family === 'Baka Fraunces' ? (900 as const) : (400 as const),
			style: face.italic ? ('italic' as const) : ('normal' as const),
			data: await readSfnt(face),
		})),
	);
	const directory = join(cache, 'cards');
	mkdirSync(directory, { recursive: true });
	async function publish(path: string, { tree, width, height }: ReturnType<typeof drawCard>) {
		const key = digest(JSON.stringify([tree, width, height, used.map((face) => face.sha256)]));
		const file = join(directory, `${key}.png`);
		if (!existsSync(file)) {
			const svg = await satori(tree as unknown as Parameters<typeof satori>[0], {
				width,
				height,
				fonts,
			});
			await save(file, new Resvg(svg, { font: { loadSystemFonts: false } }).render().asPng());
		}
		const target = join(output, path);
		mkdirSync(dirname(target), { recursive: true });
		copyFileSync(file, target);
	}
	await publish(urls.linkCard(), drawCard(site));
	for (const post of posts) await publish(urls.linkCard(post.slug), drawCard(site, post));
}
