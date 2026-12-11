// 把仓库里的示例内容导入一个空的 CMS：图片、文章、短记、友链与关于页。
// 需要 CMS_URL 与带 content:write、content:publish、media:write 的 CMS_TOKEN。
// 站点设置只能在管理界面里改，这里不导入。已存在同名 slug 的文章会跳过，可以重复运行。
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
	buildPath,
	friendListResponseSchema,
	type Media,
	type MediaRef,
	mediaSchema,
	noteListResponseSchema,
	postListResponseSchema,
	postSchema,
	type RouteName,
	routes,
} from '@bakablog/contract';
import { buildFixture } from '../fixtures/build.ts';

const { CMS_URL, CMS_TOKEN } = process.env;
if (!CMS_URL || !CMS_TOKEN) throw new Error('需要 CMS_URL 与 CMS_TOKEN');

async function call(
	name: RouteName,
	options: { params?: Record<string, string>; json?: unknown; form?: FormData } = {},
): Promise<unknown> {
	const response = await fetch(new URL(buildPath(name, options.params), CMS_URL), {
		method: routes[name].method,
		headers: {
			Authorization: `Bearer ${CMS_TOKEN}`,
			...(options.json !== undefined && { 'Content-Type': 'application/json' }),
		},
		...(options.json !== undefined && { body: JSON.stringify(options.json) }),
		...(options.form && { body: options.form }),
	});
	if (!response.ok)
		throw new Error(`${name} 失败：HTTP ${response.status} ${await response.text()}`);
	return response.status === 204 ? null : response.json();
}

const staging = mkdtempSync(join(tmpdir(), 'bakablog-seed-'));
try {
	const fixture = await buildFixture(staging);

	// 图片换成 CMS 分配的 ID 与路径。
	const uploaded = new Map<string, Media>();
	for (const item of fixture.media) {
		const form = new FormData();
		const bytes = readFileSync(join(staging, item.id, item.filename));
		form.set('file', new Blob([bytes], { type: item.mime }), item.filename);
		uploaded.set(item.id, mediaSchema.parse(await call('mediaUpload', { form })));
	}
	const media = (id: string) => {
		const found = uploaded.get(id);
		if (!found) throw new Error(`示例内容引用了未上传的图片 ${id}`);
		return found;
	};
	const ref = (source: MediaRef): MediaRef => ({
		mediaId: media(source.mediaId).id,
		alt: source.alt,
	});
	const rewrite = (body: string) =>
		fixture.media.reduce((text, item) => text.replaceAll(item.path, media(item.id).path), body);

	const existing = postListResponseSchema.parse(await call('postList'));
	const slugs = new Set(existing.items.map((post) => post.slug));
	let posts = 0;
	// 从旧到新导入，让发布时间的先后与示例一致。
	for (const post of fixture.posts.toReversed()) {
		if (slugs.has(post.slug)) continue;
		const created = postSchema.parse(
			await call('postCreate', {
				json: {
					slug: post.slug,
					title: post.title,
					summary: post.summary,
					channel: post.channel,
					tags: post.tags,
					series: post.series,
					cover: post.cover ? ref(post.cover) : null,
					body: rewrite(post.body),
					pinned: post.pinned,
				},
			}),
		);
		await call('postPublish', { params: { id: created.id } });
		posts++;
	}

	let notes = 0;
	if (noteListResponseSchema.parse(await call('noteList')).total === 0) {
		for (const note of fixture.notes.toReversed()) {
			await call('noteCreate', { json: { body: note.body, images: note.images.map(ref) } });
			notes++;
		}
	}

	let friends = 0;
	if (friendListResponseSchema.parse(await call('friendList')).items.length === 0) {
		for (const { id: _, ...friend } of fixture.friends) {
			await call('friendCreate', { json: friend });
			friends++;
		}
	}

	for (const page of fixture.pages)
		await call('pageUpdate', {
			params: { key: page.key },
			json: { title: page.title, body: rewrite(page.body) },
		});

	console.log(
		`已导入：${uploaded.size} 张图片，${posts} 篇文章，${notes} 条短记，${friends} 条友链，${fixture.pages.length} 个页面`,
	);
} finally {
	rmSync(staging, { recursive: true, force: true });
}
