// 构建前把内容落到本地：配置了 CMS 就拉取导出快照与媒体文件，否则用仓库里的示例内容。
// 之后的 Astro 构建只读本地文件，产物不依赖 CMS 在线。
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildPath, type ExportSnapshot, exportSnapshotSchema } from '@bakablog/contract';
import { buildFixture } from '../fixtures/build.ts';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const cacheFile = join(root, '.cache', 'snapshot.json');
const mediaRoot = join(root, 'public', 'media');

async function fromCms(base: string, token: string): Promise<ExportSnapshot> {
	const headers = { Authorization: `Bearer ${token}` };
	const response = await fetch(new URL(buildPath('exportSnapshot'), base), { headers });
	if (!response.ok) throw new Error(`拉取内容快照失败：HTTP ${response.status}`);
	const snapshot = exportSnapshotSchema.parse(await response.json());

	for (const item of snapshot.media) {
		const target = join(mediaRoot, item.id, item.filename);
		if (existsSync(target) && sha256(readFileSync(target)) === item.sha256) continue;
		const file = await fetch(new URL(item.path, base));
		if (!file.ok) throw new Error(`下载媒体 ${item.path} 失败：HTTP ${file.status}`);
		const bytes = Buffer.from(await file.arrayBuffer());
		if (sha256(bytes) !== item.sha256) throw new Error(`媒体 ${item.path} 的内容与快照不符`);
		mkdirSync(dirname(target), { recursive: true });
		writeFileSync(target, bytes);
	}
	return snapshot;
}

const sha256 = (bytes: Buffer) => createHash('sha256').update(bytes).digest('hex');

const { CMS_URL, CMS_TOKEN } = process.env;
let snapshot: ExportSnapshot;
if (CMS_URL) {
	if (!CMS_TOKEN) throw new Error('配置了 CMS_URL 时还需要 CMS_TOKEN（只读令牌）');
	snapshot = await fromCms(CMS_URL, CMS_TOKEN);
	console.log(`已从 CMS 同步：${snapshot.posts.length} 篇文章，${snapshot.media.length} 个媒体`);
} else {
	snapshot = await buildFixture(mediaRoot);
	console.log(`未配置 CMS_URL，使用示例内容：${snapshot.posts.length} 篇文章`);
}

// 清掉快照里已经没有的媒体，避免撤回的图片留在产物里。
const keep = new Set(snapshot.media.map((item) => item.id));
if (existsSync(mediaRoot)) {
	for (const id of readdirSync(mediaRoot)) {
		if (!keep.has(id)) rmSync(join(mediaRoot, id), { recursive: true, force: true });
	}
}

mkdirSync(dirname(cacheFile), { recursive: true });
writeFileSync(cacheFile, JSON.stringify(snapshot));
