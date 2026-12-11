import * as c from '@bakablog/contract';
import { expect, it } from 'vitest';
import { z } from 'zod';
import { transaction } from '../db.ts';
import { draft, failure, fixture, picture, success } from './fixture.ts';

it('每种成功操作都有记录，失败登录匿名，失败写入随事务回滚，列表倒序分页', async () => {
	const f = await fixture(
		{ hookOrigins: ['https://example.com'] },
		{ fetch: async () => new Response() },
	);
	await failure(f.request('login', { data: { password: '口令标记' } }), 401, 'unauthenticated');
	await f.login();
	const token = await f.token(c.tokenScopeSchema.options),
		auth = `Bearer ${token.token}`;
	const post = await success(
			c.postSchema,
			f.request('postCreate', { auth, data: { ...draft, body: '正文标记' } }),
			201,
		),
		params = { id: post.id };
	const ok = async (name: c.RouteName, options: Parameters<typeof f.request>[1] = { params }) => {
		const response = await f.request(name, options);
		expect(response.ok, name).toBe(true);
	};
	const rev = (
		await success(c.postRevisionListResponseSchema, f.request('postRevisionList', { params }))
	).items[0];
	if (!rev) throw new Error('缺少初始修订');
	await ok('postUpdate', { params, data: { summary: '简介' } });
	await ok('postRevisionRestore', { params: { ...params, revisionId: rev.id } });
	await ok('postSchedule', { params, data: { at: '2027-01-01T00:00:00Z' } });
	await ok('postUnpublish');
	await ok('postPublish');
	await ok('postDelete');
	await ok('trashPostRestore');
	await ok('postDelete');
	await ok('trashPostPurge');
	const note = await success(
		c.noteSchema,
		f.request('noteCreate', { data: { body: '短记正文标记' } }),
		201,
	);
	await ok('noteUpdate', { params: { id: note.id }, data: { body: '正文标记' } });
	for (const name of ['noteUnpublish', 'notePublish', 'noteDelete'] as const)
		await ok(name, { params: { id: note.id } });
	const album = await success(
		c.albumSchema,
		f.request('albumCreate', { data: { title: '相册' } }),
		201,
	);
	await ok('albumUpdate', { params: { id: album.id }, data: { title: '修改' } });
	for (const name of ['albumPublish', 'albumUnpublish', 'albumDelete'] as const)
		await ok(name, { params: { id: album.id } });
	const project = {
		name: '作品',
		sort: 1,
		url: null,
		repo: null,
		summary: '',
		cover: null,
		state: 'active',
		year: null,
		tags: [],
	};
	const page = { title: '测试页', slug: 'test', sort: 1, showInNav: true, body: '正文标记' };
	const friend = {
		name: '友人',
		sort: 1,
		url: 'https://example.com',
		avatarUrl: null,
		description: '',
	};
	for (const [create, update, del, data] of [
		['projectCreate', 'projectUpdate', 'projectDelete', project],
		['pageCreate', 'pageUpdate', 'pageDelete', page],
		['friendCreate', 'friendUpdate', 'friendDelete', friend],
	] as const) {
		const res = await f.request(create, { data });
		expect(res.status).toBe(201);
		const params = z.object({ id: c.idSchema }).parse(await res.json());
		await ok(update, { params, data });
		await ok(del, { params });
	}
	const media = await success(c.mediaSchema, f.request('mediaUpload', { form: picture(1) }), 201);
	await ok('mediaDelete', { params: { id: media.id } });
	await ok('tagRename', { data: { from: '甲', to: '乙' } });
	await ok('writingGuideUpdate', { data: { conventions: '约定标记' } });
	const site = await success(c.siteSettingsSchema, f.request('siteSettingsGet'));
	await ok('siteSettingsUpdate', { data: site });
	const hookUrl = 'https://example.com/private-test-hook';
	await ok('deploySettingsUpdate', { data: { autoDeploy: false, hookUrl } });
	await ok('deployTrigger', {});
	await ok('tokenDelete', { params: { id: token.record.id } });
	const backup = await f.request('backupDownload');
	await backup.arrayBuffer();
	const list = (query = '') =>
		success(c.activityListResponseSchema, f.request('activityList', { query }));
	const { items, total } = await list('?limit=100');
	expect(new Set(items.map((r) => r.action))).toEqual(new Set(c.activityActionSchema.options));
	expect(items.find((r) => r.action === 'auth.login_failed')).toMatchObject({
		actor: '未知',
		subjectId: null,
	});
	expect(items.find((r) => r.action === 'post.create')).toMatchObject({
		actor: '发文助手',
		subject: post.title,
		subjectId: post.id,
	});
	expect(items[0]?.action).toBe('backup.download');
	expect(await list('?limit=1&offset=1')).toEqual({ items: [items[1]], total });
	for (const text of ['口令标记', '正文标记', '约定标记', token.token, hookUrl])
		expect(JSON.stringify(items)).not.toContain(text);
	f.db.exec(
		"CREATE TRIGGER reject_audit BEFORE INSERT ON activity BEGIN SELECT RAISE(ABORT,'测试回滚'); END;",
	);
	await failure(f.request('postCreate', { data: draft }), 500, 'internal');
	expect((await success(c.postListResponseSchema, f.request('postList'))).total).toBe(0);
	expect((await list()).total).toBe(total);
});

it('只保留最近两千条操作', async () => {
	const f = await fixture();
	await f.login();
	const seed = f.db.prepare('SELECT id,data FROM activity').get();
	const insert = f.db.prepare("INSERT INTO activity VALUES(?,json_set(?,'$.id',?))");
	transaction(f.db, () => {
		for (let i = 0; i < 1999; i++) insert.run(`seed-${i}`, String(seed?.data), `seed-${i}`);
	});
	await success(
		c.writingGuideSchema,
		f.request('writingGuideUpdate', { data: { conventions: '新记录' } }),
	);
	const list = await success(c.activityListResponseSchema, f.request('activityList'));
	expect(list.total).toBe(2000);
	expect(list.items[0]?.action).toBe('guide.update');
	expect(f.db.prepare('SELECT 1 FROM activity WHERE id=?').get(String(seed?.id))).toBeUndefined();
});
