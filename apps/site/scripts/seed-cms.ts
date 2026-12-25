// 把示例内容导入空的 CMS，不代替读者提交留言。
// 需要 CMS_URL，以及带「读取内容」「写草稿」「发布内容」「上传媒体」四项权限的 CMS_TOKEN。
// 站点设置只能在管理界面里改，这里不导入。地址已有文章在用的会跳过，可以重复运行。
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
	aboutSchema,
	buildPath,
	friendListResponseSchema,
	type Media,
	type MediaRef,
	mediaSchema,
	postSchema,
	type RouteName,
	routes,
} from '@bakablog/contract';
import { buildFetch } from '@bakablog/design/build-fetch';
import { buildFixture } from '../fixtures/build.ts';
import { configuredCms } from './cms.ts';

const cms = configuredCms();
const { CMS_TOKEN } = process.env;
if (!cms || !CMS_TOKEN) throw new Error('需要 CMS_URL 与 CMS_TOKEN');

interface Options {
	params?: Record<string, string>;
	json?: unknown;
	form?: FormData;
}
function send(name: RouteName, options: Options = {}) {
	return buildFetch(cms + buildPath(name, options.params), {
		method: routes[name].method,
		headers: {
			Authorization: `Bearer ${CMS_TOKEN}`,
			...(options.json !== undefined && { 'Content-Type': 'application/json' }),
		},
		...(options.json !== undefined && { body: JSON.stringify(options.json) }),
		...(options.form && { body: options.form }),
	});
}
async function read(name: RouteName, response: Response): Promise<unknown> {
	if (!response.ok)
		throw new Error(`${name} 失败：HTTP ${response.status} ${await response.text()}`);
	return response.json();
}
const call = async (name: RouteName, options?: Options) => read(name, await send(name, options));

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

	let posts = 0;
	// 从旧到新导入，让发布时间的先后与示例一致。
	for (const post of fixture.posts.toReversed()) {
		const response = await send('postCreate', {
			json: {
				slug: post.slug,
				title: post.title,
				summary: post.summary,
				category: post.category,
				tags: post.tags,
				cover: post.cover ? ref(post.cover) : null,
				body: rewrite(post.body),
				commentsEnabled: post.commentsEnabled,
			},
		});
		if (response.status === 409) continue;
		const created = postSchema.parse(await read('postCreate', response));
		await call('postPublish', {
			params: { id: created.id },
			json: { expectedVersion: created.version },
		});
		posts++;
	}

	let friends = 0;
	if (friendListResponseSchema.parse(await call('friendList')).items.length === 0) {
		for (const { id: _, version: _version, ...friend } of fixture.friends) {
			await call('friendCreate', { json: friend });
			friends++;
		}
	}

	const about = aboutSchema.parse(await call('aboutGet'));
	if (!about.body)
		await call('aboutUpdate', {
			json: { expectedVersion: about.version, body: rewrite(fixture.about.body) },
		});

	const skipped = fixture.posts.length - posts;
	console.log(
		`已导入：${uploaded.size} 张图片，${posts} 篇文章，${friends} 条友链${skipped ? `；${skipped} 篇的地址已有文章在用，跳过了` : ''}`,
	);
} finally {
	rmSync(staging, { recursive: true, force: true });
}
