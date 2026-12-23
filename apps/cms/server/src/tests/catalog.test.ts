import * as c from '@bakablog/contract';
import { syntaxGuide } from '@bakablog/markdown/guide';
import { expect, it } from 'vitest';
import { draft, failure, fixture, picture, success } from './fixture.ts';

it('使用位置写明哪篇文章、关于页、头像与历史版本，和未使用筛选一致', async () => {
	const f = await fixture();
	await f.login();
	const upload = (i: number) =>
		success(c.mediaSchema, f.request('mediaUpload', { form: picture(i, `photo-${i}.gif`) }), 201);
	const image = await upload(1),
		unused = await upload(2);
	const about = await success(
		c.aboutSchema,
		f.request('aboutUpdate', {
			data: { expectedVersion: 1, body: `![图](${image.path})\n\n${image.path}` },
		}),
	);
	expect((await success(c.exportSnapshotSchema, f.request('exportSnapshot'))).about).toEqual(about);
	expect(
		(
			await success(
				c.mediaUsageResponseSchema,
				f.request('mediaUsage', { params: { id: image.id } }),
			)
		).items,
	).toEqual([{ kind: 'about', id: null, label: '关于页', trashed: false }]);
	expect(
		(
			await success(
				c.mediaListResponseSchema,
				f.request('mediaList', { query: '?q=PHOTO&usage=unused' }),
			)
		).items,
	).toEqual([unused]);
	const post = await success(
		c.postSchema,
		f.request('postCreate', { data: { ...draft, body: unused.path } }),
		201,
	);
	f.tick(600_001);
	await success(
		c.postSchema,
		f.request('postUpdate', {
			params: { id: post.id },
			data: { expectedVersion: 1, body: '第二稿' },
		}),
	);
	const params = { id: unused.id };
	const past = { trashed: false, kind: 'revision', id: post.id, label: post.title };
	expect(
		(await success(c.mediaUsageResponseSchema, f.request('mediaUsage', { params }))).items,
	).toEqual([past]);
	// 现在就在用的排在前面；同一篇里用几次只算一处。
	const later = await success(
		c.postSchema,
		f.request('postCreate', {
			data: {
				...draft,
				title: '后写的',
				body: `![一](${unused.path})\n\n![二](${unused.path})`,
				cover: { mediaId: unused.id, alt: '照片' },
			},
		}),
		201,
	);
	expect(
		(await success(c.mediaUsageResponseSchema, f.request('mediaUsage', { params }))).items,
	).toEqual([{ trashed: false, kind: 'post', id: later.id, label: '后写的' }, past]);
	expect((await f.request('postDelete', { params: { id: later.id } })).status).toBe(204);
	expect((await f.request('trashPostPurge', { params: { id: later.id } })).status).toBe(204);
	expect(
		(await success(c.mediaListResponseSchema, f.request('mediaList', { query: '?usage=unused' })))
			.total,
	).toBe(0);
	await failure(f.request('mediaUsage', { params: { id: 'missing' } }), 404, 'not_found');
	const ref = { mediaId: unused.id, alt: '照片' };
	await success(
		c.postSchema,
		f.request('postUpdate', { params: { id: post.id }, data: { expectedVersion: 2, cover: ref } }),
	);
	expect((await f.request('postDelete', { params: { id: post.id } })).status).toBe(204);
	const site = await success(c.siteSettingsSchema, f.request('siteSettingsGet'));
	await success(
		c.siteSettingsSchema,
		f.request('siteSettingsUpdate', { data: { ...site, author: { ...site.author, avatar: ref } } }),
	);
	expect(
		(await success(c.mediaUsageResponseSchema, f.request('mediaUsage', { params }))).items,
	).toEqual([
		{ trashed: true, kind: 'post', id: post.id, label: post.title },
		{ trashed: false, kind: 'settings', id: null, label: '作者头像' },
	]);
});

it('发布前检查采用可链接文章和全库媒体，字数统计只计公开文章', async () => {
	const f = await fixture();
	await f.login();
	const img = await success(c.mediaSchema, f.request('mediaUpload', { form: picture(1) }), 201);
	const make = (slug: string, body: string) =>
		success(c.postSchema, f.request('postCreate', { data: { ...draft, body, slug } }), 201);
	const first = await make('public', '两字 one'),
		params = { id: first.id };
	await success(c.postSchema, f.request('postPublish', { data: { expectedVersion: 1 }, params }));
	await success(
		c.postSchema,
		f.request('postUpdate', { params, data: { expectedVersion: 2, slug: 'current' } }),
	);
	await make('hidden', '隐');
	const p = await make(
		'self',
		`[自己](/posts/self/) [旧址](/posts/public/) [现址](/posts/current/) [草稿](/posts/hidden/) ![有](${img.path}) ![缺](/media/missing/p.png)`,
	);
	const check = await success(c.postCheckSchema, f.request('postCheck', { params: { id: p.id } }));
	expect(
		check.issues
			.filter((i) => i.level === 'error')
			.map((i) => i.code)
			.sort(),
	).toEqual(['link-broken', 'media-missing']);
	expect(check.stats.images).toBe(2);
	await success(
		c.postSchema,
		f.request('postUpdate', {
			params: { id: p.id },
			data: { expectedVersion: 1, body: `![](/media/missing/${'x'.repeat(700)})` },
		}),
	);
	const long = await success(c.postCheckSchema, f.request('postCheck', { params: { id: p.id } }));
	expect(long.issues.find((i) => i.code === 'media-missing')).toMatchObject({
		message: expect.stringContaining('…'),
		line: 1,
	});
	const stats = () => success(c.statsResponseSchema, f.request('stats'));
	expect(await stats()).toMatchObject({
		words: 3,
	});
	await success(
		c.postSchema,
		f.request('postUpdate', { params, data: { expectedVersion: 3, body: '五个中文字' } }),
	);
	expect((await stats()).words).toBe(5);
	await success(c.postSchema, f.request('postUnpublish', { params }));
	expect((await stats()).words).toBe(0);
});

it('写作说明跟随分类与标签变动，新写入和历史记录中的重复标签只算一次', async () => {
	const tags = ['海', '出门', '海'];
	const f = await fixture();
	await f.login();
	await success(c.postSchema, f.request('postCreate', { data: { ...draft, tags } }), 201);
	const stored = f.db.prepare(`SELECT data->'tags' AS tags FROM posts`).get();
	expect(JSON.parse(String(stored?.tags))).toEqual(['海', '出门']);
	f.db.prepare(`UPDATE posts SET data=json_set(data,'$.tags',json(?))`).run(JSON.stringify(tags));
	expect(await (await f.request('postList')).json()).toMatchObject({
		items: [{ tags: ['海', '出门'] }],
	});
	const site = await success(c.siteSettingsSchema, f.request('siteSettingsGet'));
	await success(
		c.siteSettingsSchema,
		f.request('siteSettingsUpdate', { data: { ...site, categories: ['旅行', '生活'] } }),
	);
	const guide = await success(
		c.writingGuideSchema,
		f.request('writingGuideUpdate', { data: { conventions: '写作约定' } }),
	);
	expect(guide).toEqual({
		version: 2,
		syntax: syntaxGuide,
		categories: ['旅行', '生活'],
		conventions: '写作约定',
		tags: (await success(c.tagListResponseSchema, f.request('tagList'))).items,
	});
	expect(guide.tags).toEqual([
		{ tag: '出门', count: 1 },
		{ tag: '海', count: 1 },
	]);
});

it('两个页面同时改同一份设置，后存的得到冲突和最新序号，先存的不丢', async () => {
	const f = await fixture({ hookOrigins: ['https://hooks.example.com'] });
	await f.login();
	const { version, ...site } = await success(c.siteSettingsSchema, f.request('siteSettingsGet'));
	expect(version).toBe(1);
	const hookUrl = 'https://hooks.example.com/a';
	for (const [read, write, first, second] of [
		['siteSettingsGet', 'siteSettingsUpdate', { ...site, title: '甲' }, { ...site, title: '乙' }],
		['writingGuideGet', 'writingGuideUpdate', { conventions: '甲' }, { conventions: '乙' }],
		[
			'deploySettingsGet',
			'deploySettingsUpdate',
			{ hookUrl, autoDeploy: true },
			{ hookUrl: null, autoDeploy: false },
		],
	] as const) {
		const save = (data: object, expectedVersion: number) =>
			f.request(write, { data: { ...data, expectedVersion } });
		expect(await (await save(first, 1)).json(), write).toMatchObject({ ...first, version: 2 });
		// 没有改动不算一次写入。
		expect(await (await save(first, 2)).json(), write).toMatchObject({ version: 2 });
		expect((await failure(save(second, 1), 409, 'conflict')).version, write).toBe(2);
		expect(await (await f.request(read)).json(), write).toMatchObject(first);
		expect(await (await save(second, 2)).json(), write).toMatchObject({ ...second, version: 3 });
	}
});

it('分类改名时用着它的文章一起改，互换名字也不会混，正在编辑的页面会知道', async () => {
	const f = await fixture();
	await f.login();
	const create = (category: string) =>
		success(c.postSchema, f.request('postCreate', { data: { ...draft, category } }), 201);
	const posts = [await create('生活'), await create('技术'), await create('随笔')];
	const [life] = posts;
	expect((await f.request('postDelete', { params: { id: life?.id ?? '' } })).status).toBe(204);
	const site = await success(c.siteSettingsSchema, f.request('siteSettingsGet'));
	f.tick();
	const save = (categories: string[], categoryRenames?: Record<string, string>) =>
		f.request('siteSettingsUpdate', { data: { ...site, categories, categoryRenames } });
	const refused = async (...input: Parameters<typeof save>) =>
		(await failure(save(...input), 400, 'invalid_input')).fields?.categories;
	expect(await refused(['技术', '日常', '随笔'])).toMatch(/生活.*1 篇/);
	expect(await refused(['技术', '日常', '随笔'], { 旅行: '日常' })).toContain('旅行');
	expect(await refused(['技术', '日常', '随笔'], { 生活: '出门' })).toContain('出门');
	const stored = () =>
		f.db
			.prepare(`SELECT data->>'category' AS category,data->>'version' AS version,
				data->>'updatedAt' AS updatedAt FROM posts ORDER BY rowid`)
			.all()
			.map(({ category, version, updatedAt }) => [category, version, updatedAt]);
	const before = stored();
	const times = before.map((row) => row[2]);
	await success(
		c.siteSettingsSchema,
		save(['生活', '日常', '随笔'], { 生活: '日常', 技术: '生活' }),
	);
	expect(stored()).toEqual([
		['日常', Number(before[0]?.[1]) + 1, times[0]],
		['生活', 2, times[1]],
		['随笔', 1, times[2]],
	]);
	// 名单没变，只把一个分类并到另一个里，也照办。
	await success(c.siteSettingsSchema, save(['生活', '日常', '随笔'], { 日常: '随笔' }));
	expect(stored().map(([category]) => category)).toEqual(['随笔', '生活', '随笔']);
});

it('友链旧版本写入返回当前序号，同值写入也推进版本', async () => {
	const data = {
		name: '友人',
		url: 'https://example.com',
		avatarUrl: null,
		description: '',
		sort: 0,
	};
	const patch = { ...data, name: '改名' };
	const f = await fixture();
	await f.login();
	const item = await success(c.friendSchema, f.request('friendCreate', { data }), 201);
	expect(item.version).toBe(1);
	const params = { id: item.id };
	const save = (expectedVersion?: number) =>
		f.request('friendUpdate', { params, data: { ...patch, expectedVersion } });
	for (const invalid of [undefined, 0, 1.5])
		expect(
			(await failure(save(invalid), 400, 'invalid_input')).fields?.expectedVersion,
		).toBeTruthy();
	expect(await (await save(1)).json()).toMatchObject({ version: 2 });
	expect(await failure(save(1), 409, 'conflict')).toMatchObject({ version: 2 });
	expect(await (await save(2)).json()).toMatchObject({ version: 3 });
});
