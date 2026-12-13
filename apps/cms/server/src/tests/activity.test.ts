import * as c from '@bakablog/contract';
import { expect, it } from 'vitest';
import { z } from 'zod';
import { transaction } from '../db.ts';
import { draft, failure, fixture, picture, success } from './fixture.ts';

it('每种实际变更都有记录，失败登录匿名，失败写入随事务回滚，列表倒序分页', async () => {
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
			f.request('postCreate', { auth, data: { ...draft, body: '正文标记', tags: ['甲'] } }),
			201,
		),
		params = { id: post.id };
	const ok = async (name: c.RouteName, options: Parameters<typeof f.request>[1] = { params }) => {
		const response = await f.request(name, options);
		expect(response.ok, name).toBe(true);
	};
	const unchanged = async (
		name: c.RouteName,
		options: Parameters<typeof f.request>[1] = { params },
	) => {
		const count = () => f.db.prepare('SELECT count(*) AS n FROM activity').get()?.n;
		const before = count();
		await ok(name, options);
		expect(count(), name).toBe(before);
	};
	await unchanged('postUnpublish');
	await unchanged('postUpdate', { params, data: { expectedVersion: 2, body: '正文标记' } });
	const rev = (
		await success(c.postRevisionListResponseSchema, f.request('postRevisionList', { params }))
	).items[0];
	if (!rev) throw new Error('缺少初始修订');
	await ok('tagRename', { data: { from: '甲', to: '乙' } });
	await ok('postUpdate', { params, data: { expectedVersion: 4, title: '新标题' } });
	await ok('postRevisionRestore', {
		params: { ...params, revisionId: rev.id },
		data: { expectedVersion: 5 },
	});
	await ok('postSchedule', { params, data: { expectedVersion: 6, at: '2027-01-01T00:00:00Z' } });
	await unchanged('postSchedule', {
		params,
		data: { expectedVersion: 7, at: '2027-01-01T00:00:00Z' },
	});
	await ok('postUnpublish');
	await ok('postPublish', { params, data: { expectedVersion: 9 } });
	await unchanged('postPublish', { params, data: { expectedVersion: 10 } });
	await ok('postDelete');
	await ok('trashPostRestore');
	await ok('postDelete');
	await ok('tagDelete', { data: { tag: '乙' } });
	await ok('trashPostPurge');
	const note = await success(
		c.noteSchema,
		f.request('noteCreate', { data: { body: '短记正文标记' } }),
		201,
	);
	await ok('noteUpdate', {
		params: { id: note.id },
		data: { expectedVersion: 1, body: '正文标记' },
	});
	await unchanged('notePublish', { params: { id: note.id }, data: { expectedVersion: 2 } });
	await unchanged('noteUpdate', {
		params: { id: note.id },
		data: { expectedVersion: 3, body: '正文标记' },
	});
	for (const name of ['noteUnpublish', 'notePublish', 'noteDelete'] as const)
		await ok(name, {
			params: { id: note.id },
			...(name === 'notePublish' && { data: { expectedVersion: 5 } }),
		});
	const album = await success(
		c.albumSchema,
		f.request('albumCreate', { data: { title: '相册' } }),
		201,
	);
	await ok('albumUpdate', {
		params: { id: album.id },
		data: { expectedVersion: 1, title: '修改' },
	});
	await unchanged('albumUnpublish', { params: { id: album.id } });
	await unchanged('albumUpdate', {
		params: { id: album.id },
		data: { expectedVersion: 3, title: '修改' },
	});
	for (const name of ['albumPublish', 'albumUnpublish', 'albumDelete'] as const)
		await ok(name, {
			params: { id: album.id },
			...(name === 'albumPublish' && { data: { expectedVersion: 4 } }),
		});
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
		await unchanged(update, { params, data: { ...data, expectedVersion: 1 } });
		await ok(update, { params, data: { ...data, expectedVersion: 2, sort: 2 } });
		await ok(del, { params });
	}
	const media = await success(c.mediaSchema, f.request('mediaUpload', { form: picture(1) }), 201);
	await unchanged('mediaUpload', { form: picture(1) });
	await ok('mediaDelete', { params: { id: media.id } });
	await unchanged('tagRename', { data: { from: '甲', to: '乙' } });
	await unchanged('writingGuideUpdate', { data: { conventions: '' } });
	await ok('writingGuideUpdate', { data: { conventions: '约定标记' } });
	const site = await success(c.siteSettingsSchema, f.request('siteSettingsGet'));
	const invalid = await failure(
		f.request('siteSettingsUpdate', { data: { ...site, title: '' } }),
		400,
		'invalid_input',
	);
	expect(invalid.fields?.title).toContain('字符');
	await unchanged('siteSettingsUpdate', { data: site });
	await ok('siteSettingsUpdate', { data: { ...site, subtitle: '简介' } });
	const hookUrl = 'https://example.com/private-test-hook';
	await ok('deploySettingsUpdate', { data: { autoDeploy: false, hookUrl } });
	await unchanged('deploySettingsUpdate', { data: { autoDeploy: false, hookUrl } });
	await ok('deployTrigger', {});
	await ok('tokenDelete', { params: { id: token.record.id } });
	await ok('commentSubmit', { data: { postId: null, nickname: '读者', body: '正文标记' } });
	const comment = (await success(c.commentListResponseSchema, f.request('commentList'))).items[0];
	if (!comment) throw new Error('缺少待读留言');
	const target = { id: comment.id };
	await ok('commentStatus', { params: target, data: { status: 'approved' } });
	await ok('commentReply', { params: target, data: { body: '正文标记' } });
	await ok('commentDelete', { params: target });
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
	expect(await list('?group=content&q=标签&limit=1&offset=1')).toMatchObject({
		total: 2,
		items: [{ action: 'tag.rename' }],
	});
	expect(await list('?group=content&q=发文助手')).toMatchObject({
		total: 1,
		items: [{ action: 'post.create' }],
	});
	expect(await list('?group=deploy')).toMatchObject({ total: 2 });
	expect(await list('?group=auth&q=乙')).toEqual({ total: 0, items: [] });
	await failure(f.request('activityList', { query: '?group=unknown' }), 400, 'invalid_input');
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

it('操作与失败登录的保留额度各自独立，分别裁掉最早的记录', async () => {
	const f = await fixture();
	await f.login();
	const seed = f.db.prepare('SELECT id,data FROM activity').get();
	const insert = f.db.prepare("INSERT INTO activity VALUES(?,json_set(?,'$.id',?))");
	transaction(f.db, () => {
		for (let i = 0; i < 200; i++) {
			const id = `failed-${i}`;
			insert.run(
				id,
				JSON.stringify({
					...JSON.parse(String(seed?.data)),
					action: 'auth.login_failed',
					actor: '未知',
				}),
				id,
			);
		}
		for (let i = 0; i < 1999; i++) insert.run(`seed-${i}`, String(seed?.data), `seed-${i}`);
	});
	await success(
		c.writingGuideSchema,
		f.request('writingGuideUpdate', { data: { conventions: '新记录' } }),
	);
	await failure(f.request('login', { data: { password: '错误' } }), 401, 'unauthenticated');
	const list = await success(c.activityListResponseSchema, f.request('activityList'));
	expect(list.total).toBe(2200);
	expect(list.items.slice(0, 2).map((r) => r.action)).toEqual([
		'auth.login_failed',
		'guide.update',
	]);
	expect(f.db.prepare("SELECT 1 FROM activity WHERE id='failed-0'").get()).toBeUndefined();
	expect(f.db.prepare("SELECT 1 FROM activity WHERE id='failed-1'").get()).toBeDefined();
	expect(f.db.prepare('SELECT 1 FROM activity WHERE id=?').get(String(seed?.id))).toBeUndefined();
});
