import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { ExportSnapshot } from '@bakablog/contract';
import { buildFetch } from '@bakablog/design/build-fetch';
import sharp from 'sharp';
import { urls } from '../src/data/urls.ts';
import { cache, digest, output, save } from './files.ts';

const side = 144;
const maxBytes = 5_000_000;

async function download(url: string, request: typeof fetch) {
	const response = await request(url, { signal: AbortSignal.timeout(15_000) });
	if (!response.ok || !response.body) throw new Error(`HTTP ${response.status}`);
	const chunks: Uint8Array[] = [];
	let size = 0;
	for await (const chunk of response.body) {
		size += chunk.length;
		if (size > maxBytes) throw new Error('图片超过 5 MB');
		chunks.push(chunk);
	}
	return sharp(Buffer.concat(chunks), { limitInputPixels: 40_000_000 })
		.autoOrient()
		.resize(side, side, { fit: 'cover' })
		.webp({ quality: 82 })
		.toBuffer();
}

/**
 * 友链头像在构建时取回本站，读者打开友链页不会去请求别人的站点。
 * 取不到时先用上次构建留下的；从没取到过就返回空，页面改画序号，不让别人的站点挡住构建。
 */
export async function publishAvatars(
	friends: ExportSnapshot['friends'],
	request: typeof fetch = buildFetch,
) {
	const avatars = new Map<string, string>();
	await Promise.all(
		friends.map(async ({ id, name, avatarUrl }) => {
			if (!avatarUrl) return;
			const kept = join(cache, 'avatars', `${digest(avatarUrl)}.webp`);
			try {
				await save(kept, await download(avatarUrl, request));
			} catch (error) {
				const reason = error instanceof Error ? error.message : String(error);
				const known = existsSync(kept);
				console.warn(
					`友链「${name}」的头像没取到（${reason}），${known ? '沿用上次的' : '改用序号'}`,
				);
				if (!known) return;
			}
			const bytes = readFileSync(kept);
			const url = `${urls.media}${digest(bytes).slice(0, 24)}-${side}.webp`;
			await save(join(output, url), bytes);
			avatars.set(id, url);
		}),
	);
	return avatars;
}
