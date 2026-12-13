import * as c from '@bakablog/contract';
import { syntaxGuide } from '@bakablog/markdown/guide';
import { expect, it } from 'vitest';
import { draft, failure, fixture, picture, success } from './fixture.ts';

it('相册草稿和公开快照、独立地址、照片替换、撤回与自动部署', async () => {
	const f = await fixture(
		{ hookOrigins: ['https://example.com'] },
		{ fetch: async () => new Response() },
	);
	await f.login();
	await success(
		c.deploySettingsSchema,
		f.request('deploySettingsUpdate', {
			data: { autoDeploy: true, hookUrl: 'https://example.com/hook' },
		}),
	);
	const image = await success(c.mediaSchema, f.request('mediaUpload', { form: picture(1) }), 201);
	const ref = { mediaId: image.id, alt: '山' },
		photo = { ...ref, caption: '山顶' };
	const add = (data: unknown) => f.request('albumCreate', { data });
	const a = await success(
		c.albumSchema,
		add({ title: 'Sunrise', cover: ref, photos: [photo] }),
		201,
	);
	const b = await success(c.albumSchema, add({ title: 'Sunrise' }), 201);
	expect(a).toMatchObject({ slug: 'sunrise', status: 'draft', photos: [photo] });
	expect(b.slug).not.toBe(a.slug);
	await success(c.postSchema, f.request('postCreate', { data: { ...draft, slug: a.slug } }), 201);
	await failure(add({ title: '重复', slug: a.slug }), 409, 'conflict');
	const params = { id: a.id };
	await failure(
		f.request('albumUpdate', { params, data: { slug: b.slug, expectedVersion: a.version } }),
		409,
		'conflict',
	);
	for (const data of [
		{ cover: { mediaId: 'missing', alt: '' } },
		{ photos: [{ ...photo, mediaId: 'missing' }] },
	])
		await failure(
			f.request('albumUpdate', { params, data: { ...data, expectedVersion: a.version } }),
			400,
			'invalid_input',
		);
	expect(await success(c.albumSchema, f.request('albumGet', { params }))).toEqual(a);
	const snap = () => success(c.exportSnapshotSchema, f.request('exportSnapshot'));
	expect(await snap()).toMatchObject({ albums: [], media: [] });
	const published = await success(
		c.albumSchema,
		f.request('albumPublish', { params, data: { expectedVersion: a.version } }),
	);
	await f.advance(1000);
	expect((await success(c.deployListResponseSchema, f.request('deployList'))).items).toHaveLength(
		1,
	);
	await success(
		c.albumSchema,
		f.request('albumUpdate', {
			params,
			data: { photos: [], description: '日出', expectedVersion: published.version },
		}),
	);
	expect(await snap()).toMatchObject({
		albums: [{ id: a.id, photos: [], description: '日出' }],
		media: [image],
	});
	const list = await success(
		c.albumListResponseSchema,
		f.request('albumList', { query: '?status=draft&limit=1' }),
	);
	expect(list).toEqual({ items: [b], total: 1 });
	const withdrawn = await success(c.albumSchema, f.request('albumUnpublish', { params }));
	await f.advance(1000);
	expect((await snap()).albums).toEqual([]);
	expect(
		(
			await success(
				c.albumSchema,
				f.request('albumPublish', { params, data: { expectedVersion: withdrawn.version } }),
			)
		).publishedAt,
	).toBe(published.publishedAt);
	expect((await f.request('albumDelete', { params })).status).toBe(204);
	await failure(f.request('albumGet', { params }), 404, 'not_found');
});

it('媒体删除保护覆盖相册封面、相册照片与页面正文，使用位置只列当前内容', async () => {
	const f = await fixture();
	await f.login();
	const upload = (i: number) =>
		success(c.mediaSchema, f.request('mediaUpload', { form: picture(i, `photo-${i}.gif`) }), 201);
	const cover = await upload(1),
		photo = await upload(2),
		image = await upload(3),
		unused = await upload(4);
	const a = await success(
		c.albumSchema,
		f.request('albumCreate', {
			data: {
				title: '照片集',
				cover: { mediaId: cover.id, alt: '' },
				photos: [{ mediaId: photo.id, alt: '', caption: '' }],
			},
		}),
		201,
	);
	const p = await success(
		c.pageSchema,
		f.request('pageCreate', {
			data: {
				title: '装备',
				slug: 'gear',
				body: `![图](${image.path})`,
				sort: -1,
				showInNav: false,
			},
		}),
		201,
	);
	for (const [item, owner] of [
		[cover, { kind: 'album', id: a.id, label: '照片集' }],
		[photo, { kind: 'album', id: a.id, label: '照片集' }],
		[image, { kind: 'page', id: p.id, label: '装备' }],
	] as const) {
		const params = { id: item.id };
		await failure(f.request('mediaDelete', { params }), 409, 'conflict');
		expect(
			(await success(c.mediaUsageResponseSchema, f.request('mediaUsage', { params }))).items,
		).toEqual([{ ...owner, trashed: false }]);
	}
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
	expect(
		(await success(c.mediaUsageResponseSchema, f.request('mediaUsage', { params }))).items,
	).toEqual([]);
	await failure(f.request('mediaDelete', { params }), 409, 'conflict');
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
	const body = '🌸'.repeat(22);
	const note = await success(
		c.noteSchema,
		f.request('noteCreate', { data: { body, images: [ref], status: 'draft' } }),
		201,
	);
	const site = await success(c.siteSettingsSchema, f.request('siteSettingsGet'));
	await success(
		c.siteSettingsSchema,
		f.request('siteSettingsUpdate', { data: { ...site, author: { ...site.author, avatar: ref } } }),
	);
	expect(
		(await success(c.mediaUsageResponseSchema, f.request('mediaUsage', { params }))).items,
	).toEqual([
		{ trashed: true, kind: 'post', id: post.id, label: post.title },
		{ trashed: false, kind: 'note', id: note.id, label: '🌸'.repeat(20) },
		{ trashed: false, kind: 'settings', id: null, label: '站点设置' },
	]);
});

it('作品与自定义页面按顺序导出，检查封面、页面地址与待部署标记', async () => {
	const f = await fixture();
	await f.login();
	const image = await success(c.mediaSchema, f.request('mediaUpload', { form: picture(1) }), 201);
	const data = {
		name: '作品',
		summary: '作品简介',
		url: null,
		repo: null,
		cover: { mediaId: image.id, alt: '图' },
		tags: ['工具'],
		state: 'active',
		year: 2026,
		sort: 1,
	} as const;
	const add = (v: unknown) => f.request('projectCreate', { data: v });
	await failure(add({ ...data, cover: { mediaId: 'missing', alt: '' } }), 400, 'invalid_input');
	const a = await success(c.projectSchema, add(data), 201),
		b = await success(c.projectSchema, add({ ...data, sort: 2 }), 201);
	await success(
		c.projectSchema,
		f.request('projectUpdate', {
			params: { id: b.id },
			data: { ...data, sort: -1, name: '置顶', expectedVersion: b.version },
		}),
	);
	expect(
		(await success(c.projectListResponseSchema, f.request('projectList'))).items.map((p) => p.id),
	).toEqual([b.id, a.id]);
	expect(
		(
			await success(
				c.mediaUsageResponseSchema,
				f.request('mediaUsage', { params: { id: image.id } }),
			)
		).items,
	).toEqual([
		{ trashed: false, kind: 'project', id: a.id, label: '作品' },
		{ trashed: false, kind: 'project', id: b.id, label: '置顶' },
	]);
	const page = { title: '此刻', slug: 'now', sort: -1, showInNav: false, body: '正文' };
	const create = (data: unknown) => f.request('pageCreate', { data });
	const p = await success(c.pageSchema, create(page), 201);
	await failure(create(page), 409, 'conflict');
	await failure(create({ ...page, slug: 'posts' }), 400, 'invalid_input');
	await failure(
		f.request('pageUpdate', {
			params: { id: p.id },
			data: { ...page, slug: 'about', expectedVersion: p.version },
		}),
		409,
		'conflict',
	);
	const snap = await success(c.exportSnapshotSchema, f.request('exportSnapshot'));
	expect(snap.pages.map((v) => v.slug)).toEqual(['now', 'about']);
	expect(snap.projects.map((v) => v.id)).toEqual([b.id, a.id]);
	expect(snap.media).toEqual([image]);
	expect(await success(c.statsResponseSchema, f.request('stats'))).toMatchObject({
		projects: 2,
		pages: 2,
		mediaBytes: image.size,
		pendingDeploy: true,
	});
	for (const [name, id] of [
		['projectDelete', a.id],
		['pageDelete', p.id],
	] as const)
		expect((await f.request(name, { params: { id } })).status).toBe(204);
});

it('标签合并涵盖回收站，写作约定只存站长文本，标签与系列随内容变化', async () => {
	const f = await fixture();
	await f.login();
	const initial = await success(c.writingGuideSchema, f.request('writingGuideGet'));
	expect(initial).toEqual({
		conventions: '',
		syntax: syntaxGuide,
		channels: c.channelSchema.options.map((key) => ({ key, ...c.channelNotes[key] })),
		tags: [],
		series: [],
	});
	const make = async (tags: string[], series: string) => ({
		id: (
			await success(
				c.postSchema,
				f.request('postCreate', { data: { ...draft, tags, series: { name: series, order: 1 } } }),
				201,
			)
		).id,
	});
	const pub = await make(['原', '新'], '现有'),
		trash = await make(['原'], '已删'),
		scheduled = await make(['原'], '未来');
	await make(['原', '原'], '现有');
	await success(
		c.postSchema,
		f.request('postPublish', { data: { expectedVersion: 1 }, params: pub }),
	);
	await success(
		c.postSchema,
		f.request('postSchedule', {
			params: scheduled,
			data: { expectedVersion: 1, at: '2027-01-01T00:00:00Z' },
		}),
	);
	expect((await f.request('postDelete', { params: trash })).status).toBe(204);
	const before = f.db.prepare('SELECT generation FROM deploy_progress').get()?.generation;
	const rename = (from: string, to: string) =>
		success(c.tagRenameResponseSchema, f.request('tagRename', { data: { from, to } }));
	expect(await rename('原', '新')).toEqual({ updated: 4 });
	expect(await rename('新', '新')).toEqual({ updated: 0 });
	expect(f.db.prepare('SELECT generation FROM deploy_progress').get()?.generation).toBe(
		Number(before) + 1,
	);
	const guide = await success(
		c.writingGuideSchema,
		f.request('writingGuideUpdate', { data: { conventions: '先写草稿' } }),
	);
	expect((await success(c.tagListResponseSchema, f.request('tagList'))).items).toEqual([
		{ tag: '新', count: 4 },
	]);
	expect(guide.tags).toEqual([{ tag: '新', count: 3 }]);
	expect(guide.series).toEqual([
		{ name: '现有', count: 2 },
		{ name: '未来', count: 1 },
	]);
	expect(
		(await success(c.postSchema, f.request('trashPostRestore', { params: trash }))).tags,
	).toEqual(['新']);
	await f.restart();
	expect((await success(c.writingGuideSchema, f.request('writingGuideGet'))).conventions).toBe(
		'先写草稿',
	);
});

it('发布前检查采用可链接文章和全库媒体，统计按站点时区跨年与近 371 天边界', async () => {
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
	const site = await success(c.siteSettingsSchema, f.request('siteSettingsGet'));
	await success(
		c.siteSettingsSchema,
		f.request('siteSettingsUpdate', { data: { ...site, timezone: 'America/New_York' } }),
	);
	f.tick(6 * 3600_000);
	await success(c.noteSchema, f.request('noteCreate', { data: { body: '新年' } }), 201);
	const stats = () => success(c.statsResponseSchema, f.request('stats'));
	expect(await stats()).toMatchObject({
		words: 3,
		days: [
			{ date: '2025-12-31', posts: 1, notes: 0 },
			{ date: '2026-01-01', posts: 0, notes: 1 },
		],
	});
	await success(
		c.postSchema,
		f.request('postUpdate', { params, data: { expectedVersion: 3, body: '五个中文字' } }),
	);
	expect((await stats()).words).toBe(5);
	f.tick(369 * 86400000);
	await f.login();
	expect((await stats()).days).toHaveLength(2);
	f.tick(86400000);
	expect((await stats()).days).toEqual([{ date: '2026-01-01', posts: 0, notes: 1 }]);
	await success(c.postSchema, f.request('postUnpublish', { params }));
	expect((await stats()).words).toBe(0);
});

it('删除标签覆盖回收站、草稿和作品，每项只计一次，更新版本、部署进度与操作记录', async () => {
	const f = await fixture();
	await f.login();
	const auth = `Bearer ${(await f.token(['content:publish'])).token}`;
	const data = { tag: '去掉' };
	await failure(f.request('tagDelete', { auth, data }), 403, 'forbidden');
	await failure(f.request('tagDelete', { data: { ...data, extra: true } }), 400, 'invalid_input');
	const tags = ['去掉', '保留', '去掉'];
	const create = () =>
		success(c.postSchema, f.request('postCreate', { data: { ...draft, tags } }), 201);
	const post = await create(),
		trash = await create();
	await f.request('postDelete', { params: { id: trash.id } });
	const project = await success(
		c.projectSchema,
		f.request('projectCreate', {
			data: {
				name: '作品',
				summary: '',
				url: null,
				repo: null,
				cover: null,
				tags,
				state: 'active',
				year: null,
				sort: 0,
			},
		}),
		201,
	);
	const generation = () =>
		Number(f.db.prepare('SELECT generation FROM deploy_progress').get()?.generation);
	const before = generation();
	const remove = () => success(c.tagDeleteResponseSchema, f.request('tagDelete', { data }));
	expect(await remove()).toEqual({ updated: 3 });
	expect(await remove()).toEqual({ updated: 0 });
	expect(generation()).toBe(before + 1);
	expect(
		await success(c.postSchema, f.request('postGet', { params: { id: post.id } })),
	).toMatchObject({ tags: ['保留'], version: 2 });
	expect(
		await success(c.postSchema, f.request('trashPostRestore', { params: { id: trash.id } })),
	).toMatchObject({ tags: ['保留'], version: 4 });
	expect((await success(c.projectListResponseSchema, f.request('projectList'))).items).toEqual([
		{ ...project, tags: ['保留'], version: 2 },
	]);
	expect(
		await success(
			c.activityListResponseSchema,
			f.request('activityList', { query: '?q=删除了标签' }),
		),
	).toMatchObject({ total: 1, items: [{ subject: '去掉' }] });
});

const projectInput = {
	name: '作品',
	summary: '旧简介',
	url: null,
	repo: null,
	cover: null,
	tags: ['海', '海', '出门'],
	state: 'active',
	year: null,
	sort: 0,
};

it('标签管理按文章、回收站与作品计数，写作说明只统计非回收站文章', async () => {
	const f = await fixture();
	await f.login();
	const create = () =>
		success(c.postSchema, f.request('postCreate', { data: { ...draft, tags: ['海', '海'] } }), 201);
	const trash = await create();
	await create();
	await f.request('postDelete', { params: { id: trash.id } });
	await success(c.projectSchema, f.request('projectCreate', { data: projectInput }), 201);
	const { items } = await success(c.tagListResponseSchema, f.request('tagList'));
	expect(items).toEqual([
		{ tag: '海', count: 3 },
		{ tag: '出门', count: 1 },
	]);
	expect((await success(c.writingGuideSchema, f.request('writingGuideGet'))).tags).toEqual([
		{ tag: '海', count: 1 },
	]);
	for (const { tag, count } of items)
		expect(
			await success(c.tagDeleteResponseSchema, f.request('tagDelete', { data: { tag } })),
		).toEqual({ updated: count });
});

it('新写入的文章与作品持久化去重后的标签，历史重复记录读取与计数也去重', async () => {
	const f = await fixture();
	await f.login();
	await success(
		c.postSchema,
		f.request('postCreate', { data: { ...draft, tags: projectInput.tags } }),
		201,
	);
	await success(c.projectSchema, f.request('projectCreate', { data: projectInput }), 201);
	for (const table of ['posts', 'projects']) {
		const stored = f.db.prepare(`SELECT data->'tags' AS tags FROM ${table}`).get();
		expect(JSON.parse(String(stored?.tags))).toEqual(['海', '出门']);
		f.db
			.prepare(`UPDATE ${table} SET data=json_set(data,'$.tags',json(?))`)
			.run(JSON.stringify(projectInput.tags));
	}
	for (const route of ['postList', 'projectList'] as const)
		expect(await (await f.request(route)).json()).toMatchObject({
			items: [{ tags: ['海', '出门'] }],
		});
	expect((await success(c.tagListResponseSchema, f.request('tagList'))).items).toEqual([
		{ tag: '出门', count: 2 },
		{ tag: '海', count: 2 },
	]);
});

it('改名、合并、删除只推进受影响作品版本，旧表单不能写回标签', async () => {
	const f = await fixture();
	await f.login();
	const { id } = await success(
		c.projectSchema,
		f.request('projectCreate', { data: projectInput }),
		201,
	);
	await success(
		c.projectSchema,
		f.request('projectCreate', { data: { ...projectInput, tags: [] } }),
		201,
	);
	for (const [from, to, version, tags] of [
		['海', '水', 2, ['水', '出门']],
		['水', '出门', 3, ['出门']],
		['出门', null, 4, []],
	] as const) {
		const change = to
			? f.request('tagRename', { data: { from, to } })
			: f.request('tagDelete', { data: { tag: from } });
		expect(await success(c.tagRenameResponseSchema, change)).toEqual({ updated: 1 });
		const stale = f.request('projectUpdate', {
			params: { id },
			data: { ...projectInput, expectedVersion: version - 1, summary: '旧表单' },
		});
		expect(await failure(stale, 409, 'conflict')).toMatchObject({ version });
		expect(
			(await success(c.projectListResponseSchema, f.request('projectList'))).items,
		).toMatchObject([{ id, tags, version, summary: '旧简介' }, { version: 1 }]);
	}
});

it.each([
	['projectCreate', 'projectUpdate', projectInput, { ...projectInput, summary: '修改' }],
	[
		'friendCreate',
		'friendUpdate',
		{ name: '友人', url: 'https://example.com', avatarUrl: null, description: '', sort: 0 },
		{ name: '改名', url: 'https://example.com', avatarUrl: null, description: '', sort: 0 },
	],
	[
		'pageCreate',
		'pageUpdate',
		{ title: '页面', slug: 'now', body: '', showInNav: false, sort: 0 },
		{ title: '新页面', slug: 'now', body: '', showInNav: false, sort: 0 },
	],
	['noteCreate', 'noteUpdate', { body: '短记', status: 'draft' }, { body: '改后' }],
	['albumCreate', 'albumUpdate', { title: '相册' }, { title: '改后' }],
] as const)(
	'%s 的旧版本写入返回当前序号，同值写入也推进版本',
	async (create, update, data, patch) => {
		const f = await fixture();
		await f.login();
		const res = await f.request(create, { data });
		expect(res.status).toBe(201);
		const item = (await res.json()) as { id: string; version: number };
		expect(item.version).toBe(1);
		const params = { id: item.id };
		const save = (expectedVersion?: number) =>
			f.request(update, { params, data: { ...patch, expectedVersion } });
		for (const invalid of [undefined, 0, 1.5])
			expect(
				(await failure(save(invalid), 400, 'invalid_input')).fields?.expectedVersion,
			).toBeTruthy();
		expect(await (await save(1)).json()).toMatchObject({ version: 2 });
		expect(await failure(save(1), 409, 'conflict')).toMatchObject({ version: 2 });
		expect(await (await save(2)).json()).toMatchObject({ version: 3 });
		if (update === 'noteUpdate' || update === 'albumUpdate') {
			const publish = (expectedVersion: number) =>
				f.request(update === 'noteUpdate' ? 'notePublish' : 'albumPublish', {
					params,
					data: { expectedVersion },
				});
			expect(await failure(publish(2), 409, 'conflict')).toMatchObject({ version: 3 });
			expect(await (await publish(3)).json()).toMatchObject({ version: 4 });
			expect(await failure(save(3), 409, 'conflict')).toMatchObject({ version: 4 });
		}
	},
);
