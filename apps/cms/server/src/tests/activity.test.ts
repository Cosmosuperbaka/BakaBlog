import { randomUUID } from 'node:crypto';
import * as c from '@bakablog/contract';
import { expect, it } from 'vitest';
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
	await ok('postUpdate', { params, data: { expectedVersion: 3, tags: ['乙'] } });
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
	await ok('trashPostPurge');
	await ok('aboutUpdate', { data: { body: '正文标记', expectedVersion: 1 } });
	await unchanged('aboutUpdate', { data: { body: '正文标记', expectedVersion: 2 } });
	for (const action of ['friendApplicationApprove', 'friendApplicationReject'] as const) {
		await ok('friendApply', {
			data: { name: action, url: 'https://example.com', description: '来访' },
		});
		const application = (
			await success(c.friendApplicationListResponseSchema, f.request('friendApplicationList'))
		).items[0];
		await ok(action, { params: { id: application?.id ?? '' } });
	}
	const friend = {
		name: '友人',
		sort: 1,
		url: 'https://example.com',
		avatarUrl: null,
		description: '',
	};
	const created = await success(c.friendSchema, f.request('friendCreate', { data: friend }), 201);
	const targetFriend = { id: created.id };
	await unchanged('friendUpdate', {
		params: targetFriend,
		data: { ...friend, expectedVersion: 1 },
	});
	await ok('friendUpdate', {
		params: targetFriend,
		data: { ...friend, expectedVersion: 2, sort: 2 },
	});
	await ok('friendDelete', { params: targetFriend });
	const media = await success(c.mediaSchema, f.request('mediaUpload', { form: picture(1) }), 201);
	await unchanged('mediaUpload', { form: picture(1) });
	await ok('mediaDelete', { params: { id: media.id } });
	await unchanged('writingGuideUpdate', { data: { conventions: '' } });
	await ok('writingGuideUpdate', { data: { conventions: '约定标记' } });
	const site = await success(c.siteSettingsSchema, f.request('siteSettingsGet'));
	const invalid = await failure(
		f.request('siteSettingsUpdate', { data: { ...site, title: '' } }),
		400,
		'invalid_input',
	);
	expect(invalid.fields?.title).toBe('请填写标题');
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
	const data = { id: randomUUID(), page: { kind: 'home' }, referrer: '', device: 'desktop' };
	const headers = { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0) Chrome/143.0.0.0' };
	await f.request('visitStart', { auth: '', data, headers });
	const today = { query: '?from=2026-01-01&to=2026-01-01' };
	await ok('visitClear', today);
	await unchanged('visitClear', today);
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
	expect(await list('?group=content&q=申请&limit=1&offset=1')).toMatchObject({
		total: 2,
		items: [{ action: 'friend.approve' }],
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

it('接着改同一篇只更新最近一条记录，换了人、隔得久或中间做过别的就另记', async () => {
	const f = await fixture();
	await f.login();
	const auth = `Bearer ${(await f.token(['content:write'])).token}`;
	const make = async () =>
		(await success(c.postSchema, f.request('postCreate', { data: draft }), 201)).id;
	const [one, two] = [await make(), await make()];
	const versions = new Map([
		[one, 1],
		[two, 1],
	]);
	async function update(id: string, title: string, as?: string) {
		const expectedVersion = versions.get(id) ?? 1;
		versions.set(id, expectedVersion + 1);
		await success(
			c.postSchema,
			f.request('postUpdate', {
				params: { id },
				data: { expectedVersion, title },
				...(as && { auth: as }),
			}),
		);
	}
	const records = async (action: c.ActivityAction) =>
		(await success(c.activityListResponseSchema, f.request('activityList'))).items.filter(
			(item) => item.action === action,
		);
	const log = async () =>
		(await records('post.update')).map((item) => `${item.actor} ${item.subject}`);
	await update(two, '零');
	await update(one, '一');
	f.tick(600_000);
	await update(one, '二');
	// 有人在外面试密码，不算中间做过别的。
	await failure(f.request('login', { data: { password: '错误' } }), 401, 'unauthenticated');
	f.tick(600_000);
	await update(one, '三');
	expect(await log()).toEqual(['管理界面 三', '管理界面 零']);
	expect((await records('post.update'))[0]?.createdAt).toBe(f.deps.now().toISOString());
	expect(await records('post.create')).toHaveLength(2);
	await update(one, '四', auth);
	await update(two, '五', auth);
	f.tick(600_001);
	await update(two, '六', auth);
	await success(
		c.writingGuideSchema,
		f.request('writingGuideUpdate', { data: { conventions: '约定' } }),
	);
	await update(two, '七', auth);
	expect(await log()).toEqual([
		'发文助手 七',
		'发文助手 六',
		'发文助手 五',
		'发文助手 四',
		'管理界面 三',
		'管理界面 零',
	]);
});
