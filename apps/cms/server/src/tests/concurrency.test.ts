import { DatabaseSync } from 'node:sqlite';
import * as c from '@bakablog/contract';
import { expect, it, vi } from 'vitest';
import { content } from '../content.ts';
import { documents, transaction } from '../db.ts';
import { draft, failure, fixture, success } from './fixture.ts';

const at = '2027-01-01T00:00:00Z';
it.each([
	['postUpdate', { body: '覆盖' }],
	['postPublish', {}],
	['postSchedule', { at }],
	['postRevisionRestore', {}],
] as const)('%s 必须带前提，旧序号返回当前序号且不落库', async (name, data) => {
	const f = await fixture();
	await f.login();
	const post = await success(c.postSchema, f.request('postCreate', { data: draft }), 201);
	const params = { id: post.id };
	const revisions = () =>
		success(c.postRevisionListResponseSchema, f.request('postRevisionList', { params }));
	const revisionId = (await revisions()).items[0]?.id ?? '';
	f.tick(600_001);
	const saved = await success(
		c.postSchema,
		f.request('postUpdate', { params, data: { body: '已保存', expectedVersion: post.version } }),
	);
	const before = await revisions();
	const write = (input: unknown) =>
		f.request(name, { params: { ...params, revisionId }, data: input });
	expect((await failure(write(data), 400, 'invalid_input')).fields).toHaveProperty(
		'expectedVersion',
	);
	const error = await failure(write({ ...data, expectedVersion: post.version }), 409, 'conflict');
	expect(error.version).toBe(saved.version);
	expect(await success(c.postSchema, f.request('postGet', { params }))).toEqual(saved);
	expect(await revisions()).toEqual(before);
	expect((await success(c.statsResponseSchema, f.request('stats'))).pendingChanges).toBe(0);
});

it('同一序号并发写入只有一次成功，时间戳相同也不丢更新', async () => {
	const f = await fixture();
	await f.login();
	const post = await success(c.postSchema, f.request('postCreate', { data: draft }), 201);
	const params = { id: post.id };
	const results = await Promise.all(
		['甲', '乙'].map((body) =>
			f.request('postUpdate', { params, data: { expectedVersion: post.version, body } }),
		),
	);
	expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
	const saved = await success(c.postSchema, f.request('postGet', { params }));
	expect(saved).toMatchObject({ version: 2, updatedAt: post.updatedAt });
	for (const response of results) {
		if (response.ok) expect(await success(c.postSchema, response)).toEqual(saved);
		else expect((await failure(response, 409, 'conflict')).version).toBe(2);
	}
});

it('每次写入推进序号，涵盖相同内容、合并修订、定时发布和回收站', async () => {
	const f = await fixture();
	await f.login();
	const post = await success(
		c.postSchema,
		f.request('postCreate', { data: { ...draft, tags: ['甲'] } }),
		201,
	);
	expect(post.version).toBe(1);
	const params = { id: post.id };
	const get = () => success(c.postSchema, f.request('postGet', { params }));
	const write = (name: c.RouteName, data?: unknown) =>
		success(c.postSchema, f.request(name, { params, data }));
	expect((await write('postUpdate', { expectedVersion: 1, body: draft.body })).version).toBe(2);
	expect((await write('postUpdate', { expectedVersion: 2, body: '新稿' })).version).toBe(3);
	expect(
		(await success(c.postRevisionListResponseSchema, f.request('postRevisionList', { params })))
			.items,
	).toHaveLength(1);
	expect(
		(
			await write('postSchedule', {
				expectedVersion: 3,
				at: new Date(+f.deps.now() + 1000).toISOString(),
			})
		).version,
	).toBe(4);
	await f.advance(1000);
	expect(await get()).toMatchObject({ version: 5, status: 'published' });
	expect((await write('postUnpublish')).version).toBe(6);
	expect((await write('postPublish', { expectedVersion: 6 })).version).toBe(7);
	expect((await f.request('postDelete', { params })).status).toBe(204);
	expect(
		(await success(c.postListResponseSchema, f.request('trashPostList'))).items[0]?.version,
	).toBe(8);
	expect(await write('trashPostRestore')).toMatchObject({ version: 9, tags: ['甲'] });
	expect((await f.request('postDelete', { params })).status).toBe(204);
	// 删除提交后行已不存在，在删除前观察最后一次递增。
	f.db.exec(`CREATE TEMP TRIGGER check_version BEFORE DELETE ON posts
		WHEN OLD.data->>'version' <> 11 BEGIN SELECT RAISE(ABORT,'删除前序号不符'); END`);
	expect((await f.request('trashPostPurge', { params })).status).toBe(204);
	await failure(f.request('postGet', { params }), 404, 'not_found');
});

it.each(['siteSettingsUpdate', 'postCreate', 'postUpdate'] as const)(
	'%s 取得写锁前另一个连接先提交，分类校验以锁内最新状态为准',
	async (route) => {
		const f = await fixture();
		await f.login();
		const site = await success(c.siteSettingsSchema, f.request('siteSettingsGet'));
		const { version: expectedVersion, ...rest } = { ...site, categories: ['生活'] };
		const reduced = { ...rest, expectedVersion, categoryRenames: {} };
		const article = { ...draft, category: '游戏' };
		const original = await success(c.postSchema, f.request('postCreate', { data: draft }), 201);
		using other = new DatabaseSync(f.db.location() ?? '');
		const cms = content({ ...f.deps, db: other }, documents(other), () => {});
		const exec = f.db.exec.bind(f.db);
		let committed = false;
		// 精确安排在请求解码之后、取得写锁之前，移到事务外的预查会读到旧值。
		using lock = vi.spyOn(f.db, 'exec').mockImplementation((sql) => {
			if (sql === 'BEGIN IMMEDIATE' && !committed) {
				transaction(other, () => {
					if (route === 'siteSettingsUpdate')
						cms.createPost(article, { kind: 'session', digest: 'test', name: '管理界面' });
					else cms.updateSite(reduced, '管理界面');
				});
				committed = true;
			}
			exec(sql);
		});
		const data =
			route === 'siteSettingsUpdate'
				? reduced
				: route === 'postCreate'
					? article
					: { expectedVersion: 1, category: '游戏' };
		const error = await failure(
			f.request(route, { params: { id: original.id }, data }),
			400,
			'invalid_input',
		);
		expect(lock).toHaveBeenCalledWith('BEGIN IMMEDIATE');
		expect(committed).toBe(true);
		expect(error.fields).toHaveProperty(route === 'siteSettingsUpdate' ? 'categories' : 'category');
		const settings = await success(c.siteSettingsSchema, f.request('siteSettingsGet'));
		expect(settings).toEqual(
			route === 'siteSettingsUpdate' ? site : { ...rest, version: expectedVersion + 1 },
		);
		const list = await success(
			c.postListResponseSchema,
			f.request('postList', { query: '?category=游戏' }),
		);
		expect(list.total).toBe(route === 'siteSettingsUpdate' ? 1 : 0);
		expect(
			await success(c.postSchema, f.request('postGet', { params: { id: original.id } })),
		).toEqual(original);
	},
);

it('使用分类的篇数包含回收站，清空引用后可移除分类', async () => {
	const f = await fixture();
	await f.login();
	const create = () => success(c.postSchema, f.request('postCreate', { data: draft }), 201);
	const first = await create();
	const params = { id: (await create()).id };
	expect((await f.request('postDelete', { params })).status).toBe(204);
	const site = await success(c.siteSettingsSchema, f.request('siteSettingsGet'));
	const drop = () => f.request('siteSettingsUpdate', { data: { ...site, categories: ['技术'] } });
	expect((await failure(drop(), 400, 'invalid_input')).fields?.categories).toMatch(/生活.*2 篇/);
	await success(
		c.postSchema,
		f.request('postUpdate', {
			params: { id: first.id },
			data: { category: '技术', expectedVersion: 1 },
		}),
	);
	expect((await failure(drop(), 400, 'invalid_input')).fields?.categories).toMatch(/生活.*1 篇/);
	expect(
		(
			await success(
				c.postListResponseSchema,
				f.request('trashPostList', { query: '?category=生活' }),
			)
		).total,
	).toBe(1);
	expect((await f.request('trashPostPurge', { params })).status).toBe(204);
	expect((await success(c.siteSettingsSchema, drop())).categories).toEqual(['技术']);
});

it('来源取决于创建身份，令牌即便取名管理界面也不能冒充会话，后续编辑不改来源', async () => {
	const f = await fixture();
	await f.login();
	const auth = `Bearer ${(await f.token(['content:write'], undefined, '管理界面')).token}`;
	for (const origin of ['manual', 'agent']) {
		const post = await success(
			c.postSchema,
			f.request('postCreate', { data: draft, ...(origin === 'agent' && { auth }) }),
			201,
		);
		expect(post.origin).toBe(origin);
		const params = { id: post.id };
		await failure(
			f.request('postUpdate', { params, data: { expectedVersion: 1, origin } }),
			400,
			'invalid_input',
		);
		const saved = await success(
			c.postSchema,
			f.request('postUpdate', {
				params,
				data: { expectedVersion: 1, title: '另一人修改' },
				...(origin === 'manual' && { auth }),
			}),
		);
		expect(saved.origin).toBe(origin);
	}
});

it('更新未指定分类时不会因原分类缺失阻止修改，显式传入时仍校验', async () => {
	const f = await fixture();
	await f.login();
	const { id } = await success(c.postSchema, f.request('postCreate', { data: draft }), 201);
	const params = { id };
	// 正常接口不允许此状态，直接造出缺少原分类的站点以区分两条校验路径。
	f.db
		.prepare("UPDATE settings SET data=json_set(data,'$.categories',json(?)) WHERE id='site'")
		.run(JSON.stringify(['随笔']));
	const post = await success(
		c.postSchema,
		f.request('postUpdate', { params, data: { body: '保留分类', expectedVersion: 1 } }),
	);
	expect(post.category).toBe(draft.category);
	const error = await failure(
		f.request('postUpdate', { params, data: { category: draft.category, expectedVersion: 2 } }),
		400,
		'invalid_input',
	);
	expect(error.fields).toHaveProperty('category');
});
