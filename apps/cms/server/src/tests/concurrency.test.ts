import * as c from '@bakablog/contract';
import { expect, it } from 'vitest';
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
	expect((await success(c.statsResponseSchema, f.request('stats'))).pendingDeploy).toBe(false);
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

it('每次写入推进序号，涵盖相同内容、合并修订、定时发布、标签和回收站', async () => {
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
	expect((await f.request('tagRename', { data: { from: '甲', to: '乙' } })).ok).toBe(true);
	expect(await write('trashPostRestore')).toMatchObject({ version: 10, tags: ['乙'] });
	expect((await f.request('postDelete', { params })).status).toBe(204);
	// 删除提交后行已不存在，在删除前观察最后一次递增。
	f.db.exec(`CREATE TEMP TRIGGER check_version BEFORE DELETE ON posts
		WHEN OLD.data->>'version' <> 12 BEGIN SELECT RAISE(ABORT,'删除前序号不符'); END`);
	expect((await f.request('trashPostPurge', { params })).status).toBe(204);
	await failure(f.request('postGet', { params }), 404, 'not_found');
});
