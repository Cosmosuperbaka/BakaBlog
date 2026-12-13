import { copyFileSync, existsSync, mkdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ensureSources, faces } from '@bakablog/design/fonts';
import { Resvg } from '@resvg/resvg-js';
import satori from 'satori';
import { absolute, urls } from '../src/data/urls.ts';
import type { SiteData } from '../src/data/views.ts';
import { drawCard } from './card.ts';
import { cache, digest, output, save } from './files.ts';

export async function publishCards({ origin, site, posts }: SiteData) {
	const fontDir = fileURLToPath(
		new URL('../.cache/sources/', import.meta.resolve('@bakablog/design/fonts')),
	);
	const face = faces.find((item) => item.family === 'Baka Serif' && item.weight === 400);
	if (!face) throw new Error('分享图缺少宋体源文件');
	await ensureSources();
	const fonts = [
		{ name: face.family, weight: face.weight, data: readFileSync(join(fontDir, face.source)) },
	];
	const directory = join(cache, 'cards');
	mkdirSync(directory, { recursive: true });
	async function publish(path: string, card: ReturnType<typeof drawCard>) {
		const { tree, width, height } = await card;
		const key = digest(JSON.stringify([tree, width, height, face?.sha256]));
		const file = join(directory, `${key}.png`);
		if (!existsSync(file)) {
			const svg = await satori(tree as unknown as Parameters<typeof satori>[0], {
				width,
				height,
				fonts,
			});
			const png = new Resvg(svg, { font: { loadSystemFonts: false } }).render().asPng();
			save(file, png);
		}
		const target = join(output, path);
		mkdirSync(dirname(target), { recursive: true });
		copyFileSync(file, target);
	}
	await publish(urls.linkCard(), drawCard(site));
	for (const post of posts) {
		await publish(urls.linkCard(post.slug), drawCard(site, post));
		await publish(urls.shareCard(post.slug), drawCard(site, post, absolute(post.url, origin)));
	}
}
