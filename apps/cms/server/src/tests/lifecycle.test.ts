import * as c from '@bakablog/contract';
import { expect, it, vi } from 'vitest';
import { draft, failure, fixture, picture, success } from './fixture.ts';

it('修订的固定窗口含第十分钟，越界一毫秒即另存，跨操作者另存', async () => {
	const f = await fixture();
	await f.login();
	const post = await success(c.postSchema, f.request('postCreate', { data: draft }), 201);
	const params = { id: post.id };
	let version = post.version;
	const update = (data: Partial<c.PostForm>, auth?: string) =>
		success(
			c.postSchema,
			f.request('postUpdate', {
				params,
				data: { ...data, expectedVersion: version++ },
				...(auth && { auth }),
			}),
		);
	const history = async () =>
		(await success(c.postRevisionListResponseSchema, f.request('postRevisionList', { params })))
			.items;
	const first = (await history())[0];
	f.tick(600_000);
	expect((await update({ canonicalUrl: 'https://example.com/original' })).contentUpdatedAt).toBe(
		post.createdAt,
	);
	const next = await update({ body: '第二稿' });
	expect(next.contentUpdatedAt).toBe(f.deps.now().toISOString());
	expect(await history()).toEqual([{ ...first, words: 3, createdAt: next.updatedAt }]);
	expect(
		await success(
			c.postRevisionSchema,
			f.request('postRevisionGet', { params: { ...params, revisionId: first?.id ?? '' } }),
		),
	).toMatchObject({ body: '第二稿', title: draft.title });
	f.tick(1);
	const saved = await update({ title: '定稿' });
	const auth = `Bearer ${(await f.token(['content:write'])).token}`;
	f.tick(1);
	await update({ body: '助手修订' }, auth);
	const versions = await history();
	expect(versions.map((v) => v.author)).toEqual(['发文助手', '管理界面', '管理界面']);
	expect(versions[1]?.createdAt).toBe(saved.contentUpdatedAt);
});

it('一次删掉或换掉一大段就另起修订，窗口里写过的内容找得回来', async () => {
	const f = await fixture();
	await f.login();
	const long = Array.from({ length: 1000 }, (_, i) => String.fromCharCode(0x4e00 + i)).join('');
	const bodies = async (...steps: string[]) => {
		const { id } = await success(c.postSchema, f.request('postCreate', { data: draft }), 201);
		for (const [i, body] of steps.entries())
			await success(
				c.postSchema,
				f.request('postUpdate', { params: { id }, data: { expectedVersion: i + 1, body } }),
			);
		return f.db
			.prepare("SELECT data->>'body' AS body FROM revisions WHERE post_id=? ORDER BY rowid")
			.all(id)
			.map((row) => row.body);
	};
	expect(await bodies(long, '')).toEqual([long, '']);
	expect(await bodies(long, long.slice(0, 700), long.slice(0, 400))).toEqual([
		long,
		long.slice(0, 700),
		long.slice(0, 400),
	]);
	// 整篇换成一样长的别的内容，或从中间挖掉一段，都算。
	const other = '新'.repeat(1000);
	expect(await bodies(long, other)).toEqual([long, other]);
	const holed = long.slice(0, 300) + long.slice(501);
	expect(await bodies(long, holed)).toEqual([long, holed]);
	const trimmed = long.slice(0, 300) + long.slice(500);
	expect(await bodies(long, trimmed, `${trimmed}又写了一段`)).toEqual([`${trimmed}又写了一段`]);
	expect(await bodies('甲'.repeat(500), '甲'.repeat(250))).toHaveLength(2);
});

it('发布过的地址在撤稿后继续保留，切回旧址、去重与契约上限', async () => {
	const f = await fixture();
	await f.login();
	const create = (slug: string) => f.request('postCreate', { data: { ...draft, slug } });
	const p = await success(c.postSchema, create('draft-only'), 201);
	const params = { id: p.id };
	let version = p.version;
	const rename = (slug: string) =>
		success(
			c.postSchema,
			f.request('postUpdate', { params, data: { expectedVersion: version++, slug } }),
		);
	expect((await rename('first')).previousSlugs).toEqual([]);
	await success(
		c.postSchema,
		f.request('postPublish', { params, data: { expectedVersion: version++ } }),
	);
	await rename('second');
	version = (await success(c.postSchema, f.request('postUnpublish', { params }))).version;
	expect((await rename('first')).previousSlugs).toEqual(['second']);
	await failure(create('second'), 409, 'conflict');
	for (let i = 0; i <= c.limits.previousSlugs; i++) await rename(`name-${i}`);
	expect((await rename('name-5')).previousSlugs).toEqual(
		Array.from({ length: c.limits.previousSlugs + 1 }, (_, i) => `name-${i}`).filter(
			(s) => s !== 'name-5',
		),
	);
	await success(c.postSchema, create('first'), 201);
});

it('地址被占着时说清是哪一篇，去掉旧地址后别的文章就能用', async () => {
	const f = await fixture();
	await f.login();
	const post = async (slug: string, title: string) =>
		success(c.postSchema, f.request('postCreate', { data: { ...draft, title, slug } }), 201);
	const { id } = await post('harbor', '海边');
	const params = { id };
	await success(c.postSchema, f.request('postPublish', { params, data: { expectedVersion: 1 } }));
	await success(
		c.postSchema,
		f.request('postUpdate', { params, data: { expectedVersion: 2, slug: 'pier' } }),
	);
	const refused = async (slug: string, auth?: string) => {
		const { message, fields, version } = await failure(
			f.request('postCreate', { data: { ...draft, slug }, ...(auth && { auth }) }),
			409,
			'conflict',
		);
		expect(fields).toEqual({ slug: message });
		expect(version).toBeUndefined();
		return message;
	};
	expect(await refused('pier')).toBe('《海边》正在用这个地址');
	expect(await refused('harbor')).toMatch(/《海边》的旧地址.*先在那篇的设置里去掉/);
	// 看不了内容的令牌只知道被占了，不透露标题。
	const { token } = await f.token(['content:write']);
	expect(await refused('harbor', `Bearer ${token}`)).toMatch(/^这个地址是另一篇文章的旧地址/);

	const release = (slug: string, auth?: string) =>
		f.request('postSlugRelease', { params: { id, slug }, ...(auth && { auth }) });
	const { token: writer } = await f.token(['content:write', 'content:publish']);
	await failure(release('harbor', `Bearer ${writer}`), 403, 'forbidden');
	await failure(release('pier'), 404, 'not_found');
	const published = () =>
		Number(f.db.prepare('SELECT published FROM deploy_progress').get()?.published);
	const before = published();
	expect(await success(c.postSchema, release('harbor'))).toMatchObject({
		slug: 'pier',
		previousSlugs: [],
		version: 4,
	});
	expect(published()).toBe(before + 1);
	await post('harbor', '新的一篇');
	expect((await f.request('postDelete', { params })).status).toBe(204);
	expect(await refused('pier')).toMatch(/^回收站里的《海边》占着/);
});

it('回收站隔离快照、普通列表与逐篇操作，保留管理标签，恢复草稿，永久删除释放地址和修订', async () => {
	const f = await fixture();
	await f.login();
	const make = (slug: string) =>
		f.request('postCreate', { data: { ...draft, slug, tags: ['旧文'] } });
	const p = await success(c.postSchema, make('former'), 201),
		params = { id: p.id };
	const rev = (
		await success(c.postRevisionListResponseSchema, f.request('postRevisionList', { params }))
	).items[0];
	if (!rev) throw new Error('缺少初始修订');
	await success(
		c.postSchema,
		f.request('postPublish', { params, data: { expectedVersion: p.version } }),
	);
	await success(
		c.postSchema,
		f.request('postUpdate', { params, data: { expectedVersion: 2, slug: 'current' } }),
	);
	expect((await f.request('postDelete', { params })).status).toBe(204);
	expect((await success(c.exportSnapshotSchema, f.request('exportSnapshot'))).posts).toEqual([]);
	expect((await success(c.postListResponseSchema, f.request('postList'))).total).toBe(0);
	expect((await success(c.tagListResponseSchema, f.request('tagList'))).items).toEqual([
		{ tag: '旧文', count: 1 },
	]);
	expect((await success(c.writingGuideSchema, f.request('writingGuideGet'))).tags).toEqual([]);
	expect((await success(c.statsResponseSchema, f.request('stats'))).posts).toEqual({
		draft: 0,
		scheduled: 0,
		published: 0,
		trashed: 1,
	});
	for (const name of [
		'postGet',
		'postCheck',
		'postRevisionList',
		'postRevisionGet',
		'postPublish',
		'postUnpublish',
		'postDelete',
		'postUpdate',
		'postRevisionRestore',
		'postSchedule',
	] as const)
		await failure(
			f.request(name, {
				params: { ...params, revisionId: rev.id },
				...(['postUpdate', 'postPublish', 'postSchedule', 'postRevisionRestore'].includes(name) && {
					data: {
						expectedVersion: 4,
						...(name === 'postSchedule' && { at: '2027-01-01T00:00:00Z' }),
					},
				}),
			}),
			404,
			'not_found',
		);
	const trash = await success(c.postListResponseSchema, f.request('trashPostList'));
	expect(trash.items[0]).toMatchObject({ id: p.id, deletedAt: f.deps.now().toISOString() });
	for (const slug of ['former', 'current'])
		expect((await failure(make(slug), 409, 'conflict')).message).toContain('回收站');
	const other = await success(c.postSchema, make('other'), 201);
	expect(
		(
			await failure(
				f.request('postUpdate', {
					params: { id: other.id },
					data: { expectedVersion: other.version, slug: 'former' },
				}),
				409,
				'conflict',
			)
		).message,
	).toContain('回收站');
	expect((await success(c.postSchema, f.request('trashPostRestore', { params }))).status).toBe(
		'draft',
	);
	await failure(f.request('trashPostPurge', { params }), 404, 'not_found');
	expect((await f.request('postDelete', { params })).status).toBe(204);
	expect((await f.request('trashPostPurge', { params })).status).toBe(204);
	expect(f.db.prepare('SELECT count(*) AS n FROM revisions WHERE post_id=?').get(p.id)?.n).toBe(0);
	await success(c.postSchema, make('former'), 201);
});

it('定时只在到点后发布，跨重启保留操作者，关机错过的时间在启动时补发', async () => {
	const fetch = vi.fn<typeof globalThis.fetch>().mockImplementation(async () => new Response());
	const f = await fixture({ hookOrigins: ['https://hooks.example.com'] }, { fetch });
	await f.login();
	await success(
		c.deploySettingsSchema,
		f.request('deploySettingsUpdate', {
			data: { autoDeploy: true, hookUrl: 'https://hooks.example.com/start' },
		}),
	);
	const auth = `Bearer ${(await f.token(['content:publish'])).token}`;
	const post = await success(c.postSchema, f.request('postCreate', { data: draft }), 201),
		params = { id: post.id };
	const at = new Date(+f.deps.now() + 60_000).toISOString();
	const schedule = (at: string, expectedVersion = post.version) =>
		f.request('postSchedule', { params, auth, data: { at, expectedVersion } });
	await failure(schedule(f.deps.now().toISOString()), 400, 'invalid_input');
	await failure(schedule('2020-01-01T00:00:00Z'), 400, 'invalid_input');
	const earlier = new Date(+f.deps.now() + 5000).toISOString();
	await success(
		c.postSchema,
		f.request('postSchedule', { params, data: { expectedVersion: post.version, at: earlier } }),
	);
	expect(
		await success(c.postSchema, schedule(at.replace(/^(.*)T00:(.*)Z$/, '$1T08:$2+08:00'), 2)),
	).toMatchObject({
		scheduledBy: '发文助手',
		status: 'scheduled',
		scheduledAt: at,
		publishedAt: null,
	});
	const get = () => success(c.postSchema, f.request('postGet', { params }));
	await f.advance(10_000);
	await f.restart();
	await f.advance(49_999);
	expect((await get()).status).toBe('scheduled');
	expect((await success(c.exportSnapshotSchema, f.request('exportSnapshot'))).posts).toEqual([]);
	expect(fetch).toHaveBeenCalledTimes(0);
	await f.advance(1);
	await success(
		c.postSchema,
		f.request('postUpdate', {
			params,
			data: { expectedVersion: 4, summary: '同时发生的公开变更' },
		}),
	);
	expect(await get()).toMatchObject({
		status: 'published',
		publishedAt: at,
		scheduledAt: null,
		scheduledBy: null,
	});
	expect(
		(await success(c.activityListResponseSchema, f.request('activityList'))).items.find(
			(item) => item.action === 'post.publish',
		),
	).toMatchObject({ actor: '发文助手', subjectId: post.id });
	await failure(schedule(new Date(+f.deps.now() + 1000).toISOString(), 5), 409, 'conflict');
	await f.advance(1000);
	expect((await success(c.deployListResponseSchema, f.request('deployList'))).items).toMatchObject([
		{ actor: '管理界面', trigger: 'publish', ok: true },
		{ actor: '发文助手', trigger: 'schedule', ok: true },
	]);
	await success(c.postSchema, f.request('postUnpublish', { params }));
	await f.advance(1000);
	await success(c.postSchema, schedule(new Date(+f.deps.now() + 30_000).toISOString(), 6));
	f.tick(60_000);
	await f.restart();
	expect(await get()).toMatchObject({
		status: 'published',
		publishedAt: at,
		scheduledAt: null,
		scheduledBy: null,
	});
	await f.advance(1000);
	expect(
		(await success(c.deployListResponseSchema, f.request('deployList'))).items[0],
	).toMatchObject({ trigger: 'schedule', actor: '发文助手' });
});

it('先后定下的几篇各自准点发布，一篇出错不拦住别的，过一分钟再试', async () => {
	const error = vi.fn();
	const f = await fixture({}, { logger: { error } });
	await f.login();
	const minute = 60_000;
	const make = async () =>
		(await success(c.postSchema, f.request('postCreate', { data: draft }), 201)).id;
	const plan = async (minutes: number) => {
		const id = await make();
		const at = new Date(+f.deps.now() + minutes * minute).toISOString();
		await success(
			c.postSchema,
			f.request('postSchedule', { params: { id }, data: { expectedVersion: 1, at } }),
		);
		return id;
	};
	const status = (id: string) =>
		f.db.prepare('SELECT status FROM posts WHERE id=?').get(id)?.status;
	const corrupt = (id: string, value: string) =>
		f.db.prepare("UPDATE posts SET data=json_set(data,'$.tags',json(?)) WHERE id=?").run(value, id);
	const early = await plan(60);
	const late = await plan(300);
	await f.advance(60 * minute);
	expect([early, late].map(status)).toEqual(['published', 'scheduled']);

	const broken = await plan(10);
	const next = await plan(20);
	corrupt(broken, '"坏了"');
	await f.advance(20 * minute);
	expect([broken, next].map(status)).toEqual(['scheduled', 'published']);
	expect(error.mock.lastCall?.[0]).toMatchObject({ path: `定时发布 ${broken}` });
	// 第一次失败之后每分钟一次，不会不停地试。
	expect(error).toHaveBeenCalledTimes(11);
	corrupt(broken, '[]');
	await f.advance(minute);
	expect(status(broken)).toBe('published');
	expect(error).toHaveBeenCalledTimes(11);

	// 每日清理出错，也不耽误定时。
	const trashed = await make();
	expect((await f.request('postDelete', { params: { id: trashed } })).status).toBe(204);
	corrupt(trashed, '"坏了"');
	await f.advance(31 * 24 * 60 * minute);
	await f.login();
	error.mockClear();
	const last = await plan(1);
	await f.advance(minute);
	expect(error).toHaveBeenCalledTimes(1);
	expect(error.mock.lastCall?.[0]).toMatchObject({ path: '清理过期内容' });
	expect([last, late].map(status)).toEqual(['published', 'published']);
	corrupt(trashed, '[]');
	await f.advance(minute);
	expect(status(trashed)).toBeUndefined();
});

it('公开的正文不能是空的，也不能用到丢了的图片与文件，草稿和到点发布不受限', async () => {
	const f = await fixture();
	await f.login();
	const { path } = await success(
		c.mediaSchema,
		f.request('mediaUpload', { form: picture(1) }),
		201,
	);
	const make = (body: string) =>
		success(c.postSchema, f.request('postCreate', { data: { ...draft, body } }), 201);
	const at = new Date(+f.deps.now() + 3600_000).toISOString();
	const lost = '第一段\n\n[附件][文件]\n\n[文件]: /media/lost/1.png';
	const refused = [
		['', '正文是空的'],
		[' \n', '正文是空的'],
		['![图](/media/lost/1.png)', '第 1 行：图片 /media/lost/1.png 不在媒体库里'],
		[lost, '第 3 行：链接的文件 /media/lost/1.png 不在媒体库里'],
	] as const;
	const complain = async (pending: Response | Promise<Response>, said: string) =>
		expect((await failure(pending, 400, 'invalid_input')).fields?.body).toContain(said);
	for (const [body, said] of refused) {
		const params = { id: (await make(body)).id };
		await complain(f.request('postPublish', { params, data: { expectedVersion: 1 } }), said);
		await complain(f.request('postSchedule', { params, data: { expectedVersion: 1, at } }), said);
		// 草稿怎么写都存得下。
		await success(
			c.postSchema,
			f.request('postUpdate', { params, data: { expectedVersion: 1, body: lost } }),
		);
	}

	// 代码里的示例、站外的图片和还没发布的文章只在检查里提醒。
	const fine = `![图](${path})\n\n\`![](/media/lost/1.png)\` ![](https://example.com/1.png) [下一篇](/posts/next/)`;
	const { id } = await make(lost);
	const params = { id };
	const [first] = (
		await success(c.postRevisionListResponseSchema, f.request('postRevisionList', { params }))
	).items;
	f.tick(600_001);
	const update = (expectedVersion: number, data: object) =>
		f.request('postUpdate', { params, data: { expectedVersion, ...data } });
	await success(c.postSchema, update(1, { body: fine }));
	await success(c.postSchema, f.request('postPublish', { params, data: { expectedVersion: 2 } }));
	for (const [body, said] of refused) await complain(update(3, { body }), said);
	await complain(
		f.request('postRevisionRestore', {
			params: { id, revisionId: first?.id ?? '' },
			data: { expectedVersion: 3 },
		}),
		'第 3 行',
	);
	await success(c.postSchema, f.request('postUnpublish', { params }));
	await success(
		c.postSchema,
		f.request('postSchedule', { params, data: { expectedVersion: 4, at } }),
	);
	for (const [body, said] of refused) await complain(update(5, { body }), said);

	// 图是后来才丢的：到点照发，不动正文的修改和重复发布也照常。
	f.db.exec('DELETE FROM media');
	await f.advance(3600_000);
	expect(await success(c.postSchema, update(6, { summary: '摘要' }))).toMatchObject({
		status: 'published',
		version: 7,
	});
	await success(c.postSchema, f.request('postPublish', { params, data: { expectedVersion: 7 } }));

	const about = (expectedVersion: number, body: string) =>
		f.request('aboutUpdate', { data: { expectedVersion, body } });
	await complain(about(1, lost), '第 3 行');
	await success(c.aboutSchema, about(1, '写了又删'));
	await success(c.aboutSchema, about(2, ''));
});

it('撤回与移入回收站都取消定时，清理在启动和每日运行且保留未满三十天的文章', async () => {
	const f = await fixture();
	await f.login();
	const make = async () => ({
		id: (await success(c.postSchema, f.request('postCreate', { data: draft }), 201)).id,
	});
	const a = await make(),
		b = await make();
	const day = 86400000;
	for (const params of [a, b])
		await success(
			c.postSchema,
			f.request('postSchedule', {
				params,
				data: { expectedVersion: 1, at: new Date(+f.deps.now() + day).toISOString() },
			}),
		);
	expect(await success(c.postSchema, f.request('postUnpublish', { params: a }))).toMatchObject({
		status: 'draft',
		scheduledAt: null,
		scheduledBy: null,
	});
	expect((await f.request('postDelete', { params: b })).status).toBe(204);
	expect(
		(await success(c.postListResponseSchema, f.request('trashPostList'))).items[0],
	).toMatchObject({ scheduledAt: null, scheduledBy: null });
	await f.advance(day);
	expect((await success(c.postSchema, f.request('postGet', { params: a }))).status).toBe('draft');
	expect((await f.request('postDelete', { params: a })).status).toBe(204);
	await f.advance(29 * day - 1);
	await f.login();
	const trash = async () =>
		(await success(c.postListResponseSchema, f.request('trashPostList'))).items.map((p) => p.id);
	expect(await trash()).toEqual([a.id, b.id]);
	await f.advance(1);
	expect(await trash()).toEqual([a.id]);
	f.tick(day);
	await f.restart();
	expect(await trash()).toEqual([]);
	expect(f.db.prepare('SELECT count(*) AS n FROM revisions').get()?.n).toBe(0);
});

it('登录会话共用一个修订身份，同名的两个令牌和管理界面各自另存', async () => {
	const f = await fixture();
	await f.login();
	const { id } = await success(c.postSchema, f.request('postCreate', { data: draft }), 201);
	const params = { id };
	await f.login();
	let version = 1;
	const change = (body: string, auth?: string) =>
		success(
			c.postSchema,
			f.request('postUpdate', {
				params,
				data: { expectedVersion: version++, body },
				...(auth && { auth }),
			}),
		);
	await change('重新登录');
	for (const body of ['令牌甲', '令牌乙']) {
		const auth = `Bearer ${(await f.token(['content:write'], undefined, '管理界面')).token}`;
		await change(body, auth);
	}
	const { items } = await success(
		c.postRevisionListResponseSchema,
		f.request('postRevisionList', { params }),
	);
	expect(items.map((r) => r.author)).toEqual(['管理界面', '管理界面', '管理界面']);
	const bodies = [];
	for (const r of items)
		bodies.push(
			(
				await success(
					c.postRevisionSchema,
					f.request('postRevisionGet', { params: { id, revisionId: r.id } }),
				)
			).body,
		);
	expect(bodies).toEqual(['令牌乙', '令牌甲', '重新登录']);
});

it.each(['手动', '定时'])(
	'%s发布封存最新版本，发布后同一操作者立即保存另起版本',
	async (method) => {
		const f = await fixture();
		await f.login();
		const { id } = await success(c.postSchema, f.request('postCreate', { data: draft }), 201);
		const params = { id };
		if (method === '手动')
			await success(
				c.postSchema,
				f.request('postPublish', { params, data: { expectedVersion: 1 } }),
			);
		else {
			await success(
				c.postSchema,
				f.request('postSchedule', {
					params,
					data: { expectedVersion: 1, at: new Date(+f.deps.now() + 1000).toISOString() },
				}),
			);
			await f.advance(1000);
		}
		await success(
			c.postSchema,
			f.request('postUpdate', {
				params,
				data: { expectedVersion: method === '手动' ? 2 : 3, title: '下一版' },
			}),
		);
		const { items } = await success(
			c.postRevisionListResponseSchema,
			f.request('postRevisionList', { params }),
		);
		expect(items.map((r) => r.title)).toEqual(['下一版', draft.title]);
	},
);

it.each([false, true])('版本上限按篇裁剪，仅最近发布版本受保护（已发布 %s）', async (published) => {
	const f = await fixture();
	await f.login();
	const create = () => success(c.postSchema, f.request('postCreate', { data: draft }), 201);
	const a = await create(),
		b = await create(),
		params = { id: a.id };
	const history = async (id: string) =>
		(
			await success(
				c.postRevisionListResponseSchema,
				f.request('postRevisionList', { params: { id } }),
			)
		).items;
	const original = (await history(a.id))[0];
	const getOriginal = () =>
		f.request('postRevisionGet', { params: { ...params, revisionId: original?.id ?? '' } });
	let version = a.version;
	if (published)
		version = (
			await success(
				c.postSchema,
				f.request('postPublish', { params, data: { expectedVersion: version } }),
			)
		).version;
	for (let i = 1; i <= c.limits.revisions + 1; i++) {
		f.tick(600_001);
		await success(
			c.postSchema,
			f.request('postUpdate', { params, data: { expectedVersion: version++, title: `第${i}次` } }),
		);
	}
	const revisions = await history(a.id);
	expect(revisions).toHaveLength(c.limits.revisions + Number(published));
	expect(revisions[c.limits.revisions - 1]?.title).toBe('第2次');
	expect(revisions[0]?.title).toBe(`第${c.limits.revisions + 1}次`);
	if (published) {
		expect(await success(c.postRevisionSchema, getOriginal())).toMatchObject({
			title: draft.title,
			body: draft.body,
		});
		const withdrawn = await success(c.postSchema, f.request('postUnpublish', { params }));
		await success(
			c.postSchema,
			f.request('postPublish', { params, data: { expectedVersion: withdrawn.version } }),
		);
	}
	await failure(getOriginal(), 404, 'not_found');
	expect(await history(b.id)).toHaveLength(1);
});
