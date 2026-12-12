// 把 fixtures 目录下的示例内容拼成一份符合契约的快照，供没有 CMS 时的开发与构建使用。
import { createHash } from 'node:crypto';
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
	type ExportSnapshot,
	exportSnapshotSchema,
	type Media,
	type MediaRef,
	mediaMimeSchema,
} from '@bakablog/contract';
import sharp from 'sharp';

const here = dirname(fileURLToPath(import.meta.url));

interface PostHeader {
	slug: string;
	title: string;
	summary: string;
	channel: 'life' | 'tech';
	tags: string[];
	publishedAt: string;
	cover?: { file: string; alt: string };
	series?: { name: string; order: number };
	pinned?: boolean;
}

interface NoteSource {
	body: string;
	publishedAt: string;
	images?: { file: string; alt: string }[];
}

export async function buildFixture(mediaRoot: string): Promise<ExportSnapshot> {
	const media = new Map<string, Media>();
	for (const file of readdirSync(join(here, 'media'))) {
		const bytes = readFileSync(join(here, 'media', file));
		const sha256 = createHash('sha256').update(bytes).digest('hex');
		const { width, height, format } = await sharp(bytes).metadata();
		const id = `fx-${sha256.slice(0, 10)}`;
		const target = join(mediaRoot, id, file);
		mkdirSync(dirname(target), { recursive: true });
		writeFileSync(target, bytes);
		media.set(file, {
			id,
			filename: file,
			mime: mediaMimeSchema.parse(`image/${format}`),
			size: bytes.length,
			width,
			height,
			sha256,
			path: `/media/${id}/${file}`,
			createdAt: '2025-09-21T00:00:00.000Z',
		});
	}

	const item = (file: string) => {
		const found = media.get(file);
		if (!found) throw new Error(`示例内容引用了不存在的图片 ${file}`);
		return found;
	};
	const ref = (source: { file: string; alt: string }): MediaRef => ({
		mediaId: item(source.file).id,
		alt: source.alt,
	});
	// 正文图片写成 ![说明](media:文件名)，这里换成契约规定的站内路径。
	const resolveBody = (body: string) =>
		body.replace(/\]\(media:([\w.-]+)/g, (_, file: string) => `](${item(file).path}`);

	const posts = readdirSync(join(here, 'posts'))
		.filter((file) => file.endsWith('.md'))
		.map((file) => {
			const raw = readFileSync(join(here, 'posts', file), 'utf8').replace(/\r\n/g, '\n');
			const split = raw.indexOf('\n---\n');
			const header: PostHeader = JSON.parse(raw.slice(0, split));
			return {
				id: `fx-${header.slug}`,
				slug: header.slug,
				title: header.title,
				summary: header.summary,
				channel: header.channel,
				tags: header.tags,
				series: header.series ?? null,
				cover: header.cover ? ref(header.cover) : null,
				body: resolveBody(raw.slice(split + 5)),
				pinned: header.pinned ?? false,
				commentsEnabled: true,
				comments: [],
				status: 'published' as const,
				canonicalUrl: null,
				scheduledAt: null,
				scheduledBy: null,
				previousSlugs: [],
				deletedAt: null,
				contentUpdatedAt: header.publishedAt,
				publishedAt: header.publishedAt,
				createdAt: header.publishedAt,
				updatedAt: header.publishedAt,
			};
		})
		.sort((a, b) => b.publishedAt.localeCompare(a.publishedAt));

	const site = JSON.parse(readFileSync(join(here, 'site.json'), 'utf8'));
	const notes = (site.notes as NoteSource[]).map((note, index) => ({
		id: `fx-note-${index + 1}`,
		body: note.body,
		images: (note.images ?? []).map(ref),
		status: 'published' as const,
		publishedAt: note.publishedAt,
		createdAt: note.publishedAt,
		updatedAt: note.publishedAt,
	}));

	return exportSnapshotSchema.parse({
		generatedAt: new Date().toISOString(),
		site: {
			timezone: 'Asia/Shanghai',
			footer: { icp: '', police: '', since: null, note: '' },
			license: 'cc-by-nc-sa',
			analytics: null,
			verification: { google: '', bing: '', baidu: '' },
			commentsEnabled: true,
			guestbookEnabled: true,
			...site.settings,
			author: { ...site.settings.author, avatar: ref(site.avatar) },
		},
		posts,
		guestbookComments: [],
		albums: [],
		projects: [],
		notes,
		friends: site.friends,
		pages: [
			{
				id: 'fx-about',
				slug: 'about',
				showInNav: true,
				sort: 0,
				createdAt: '2025-10-08T00:00:00.000Z',
				title: '关于',
				body: resolveBody(readFileSync(join(here, 'about.md'), 'utf8')),
				updatedAt: '2025-10-08T00:00:00.000Z',
			},
		],
		media: [...media.values()],
	});
}
