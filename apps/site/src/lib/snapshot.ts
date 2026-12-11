import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { ExportSnapshot, Media, MediaRef } from '@bakablog/contract';

// 只在构建期运行；路径相对包根目录，构建与开发都从那里启动。
export const snapshot: ExportSnapshot = JSON.parse(
	readFileSync(join(process.cwd(), '.cache', 'snapshot.json'), 'utf8'),
);

export const site = snapshot.site;

const mediaById = new Map(snapshot.media.map((item) => [item.id, item]));

/** 把媒体引用解析成可直接渲染的图片信息；快照保证被引用的媒体都在。 */
export function resolveMedia(ref: MediaRef): Media & { alt: string } {
	const item = mediaById.get(ref.mediaId);
	if (!item) throw new Error(`快照缺少媒体 ${ref.mediaId}`);
	return { ...item, alt: ref.alt };
}
