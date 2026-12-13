import { DatabaseSync } from 'node:sqlite';
import * as contract from '@bakablog/contract';
import { expect, it } from 'vitest';
import { z } from 'zod';
import { draft, failure, fixture, origin, readerOrigin, success } from './fixture.ts';

it('注册本轮契约的每一种方法与路径', async () => {
	const f = await fixture();
	const expected = Object.values(contract.routes).map((r) => `${r.method} ${r.path}`);
	expected.push(`ALL ${contract.MCP_PATH}`);
	expect(f.app.routes.map((r) => `${r.method} ${r.path}`).sort()).toEqual(expected.sort());
});
it('所有受保护的路由拒绝匿名请求', async () => {
	const f = await fixture();
	for (const [name, r] of Object.entries(contract.routes)) {
		if (r.access === 'public') continue;
		await failure(
			f.request(name as contract.RouteName, {
				params: { id: 'unknown', revisionId: 'unknown', key: 'about' },
			}),
			401,
			'unauthenticated',
		);
	}
});
it('会话 Cookie 有生产属性，登录和会话写入校验固定来源，退出后立即失效', async () => {
	const f = await fixture();
	await failure(
		f.request('login', { origin: null, data: { password: '测试用密码' } }),
		403,
		'forbidden',
	);
	const cookie = await f.login();
	for (const part of ['HttpOnly', 'Secure', 'SameSite=Lax', 'Path=/'])
		expect(cookie).toContain(part);
	expect(await success(contract.sessionResponseSchema, f.request('session'))).toEqual({
		authenticated: true,
		readerOrigin,
	});
	for (const badOrigin of [null, 'https://other.example.com', 'null']) {
		await failure(f.request('postCreate', { data: draft, origin: badOrigin }), 403, 'forbidden');
	}
	await success(contract.postSchema, f.request('postCreate', { data: draft, origin }), 201);
	const logout = await f.request('logout');
	expect(logout.headers.get('set-cookie')).toContain('Max-Age=0');
	expect(await success(contract.authResponseSchema, logout)).toEqual({ authenticated: false });
	expect(await success(contract.sessionResponseSchema, f.request('session'))).toEqual({
		authenticated: false,
		readerOrigin: null,
	});
	await failure(f.request('stats'), 401, 'unauthenticated');
});
it('未配置前台来源时，登录后的会话明确返回空值', async () => {
	const f = await fixture({ readerOrigin: '' });
	await f.login();
	expect(await success(contract.sessionResponseSchema, f.request('session'))).toEqual({
		authenticated: true,
		readerOrigin: null,
	});
});
it('失败窗口限制登录，注入时钟可推进到下一窗口及会话过期点', async () => {
	const f = await fixture();
	for (let i = 0; i < 5; i++)
		await failure(f.request('login', { data: { password: '错误' } }), 401, 'unauthenticated');
	const failures = () =>
		f.db.prepare('SELECT count(*) AS n FROM activity WHERE login_failure=1').get()?.n;
	expect(failures()).toBe(5);
	await failure(f.request('login', { data: { password: '测试用密码' } }), 429, 'rate_limited');
	expect(failures()).toBe(5);
	const other = new DatabaseSync(String(f.db.prepare('PRAGMA database_list').get()?.file));
	try {
		f.db.exec('PRAGMA busy_timeout=0');
		other.exec('BEGIN IMMEDIATE');
		await failure(f.request('login', { data: { password: '错误' } }), 429, 'rate_limited');
	} finally {
		other.close();
	}
	f.tick(15 * 60 * 1000);
	await f.login();
	f.tick(7 * 24 * 3600 * 1000);
	await failure(f.request('stats'), 401, 'unauthenticated');
});
it('令牌只显示一次，记录使用时间，按权限、过期和吊销实时鉴权', async () => {
	const f = await fixture();
	await f.login();
	const expires = new Date(f.deps.now().getTime() + 2000).toISOString();
	const { token, record } = await f.token(['content:read'], expires);
	expect(token).toMatch(/^bb_/);
	expect(token.startsWith(record.prefix)).toBe(true);
	expect(record.lastUsedAt).toBeNull();
	const stored = f.db.prepare('SELECT * FROM tokens').get();
	expect(JSON.stringify(stored)).not.toContain(token);
	expect(stored?.digest).toMatch(/^[a-f0-9]{64}$/);
	const auth = `Bearer ${token}`;
	f.tick();
	await success(contract.statsResponseSchema, f.request('stats', { auth }));
	const listing = await f.request('tokenList');
	expect(listing.headers.get('cache-control')).toBe('no-store');
	const list = await listing.text();
	expect(list).not.toContain(token);
	expect(JSON.parse(list).items[0].lastUsedAt).toBe(f.deps.now().toISOString());
	await failure(f.request('postCreate', { auth, origin: null, data: draft }), 403, 'forbidden');
	await failure(f.request('tokenList', { auth }), 403, 'forbidden');
	const mixed = await f.app.request('/api/tokens', {
		headers: { cookie: (await f.login()).split(';')[0] as string, Authorization: auth },
	});
	await failure(mixed, 403, 'forbidden');
	f.tick();
	await failure(f.request('stats', { auth }), 401, 'unauthenticated');
	const second = await f.token(['content:read']);
	expect((await f.request('tokenDelete', { params: { id: second.record.id } })).status).toBe(204);
	await failure(f.request('stats', { auth: `Bearer ${second.token}` }), 401, 'unauthenticated');
});
it('短记默认发布和显式发布都需要写入与发布两个权限', async () => {
	const f = await fixture();
	await f.login();
	const writer = `Bearer ${(await f.token(['content:write'])).token}`;
	for (const status of [undefined, 'published'])
		await failure(
			f.request('noteCreate', { auth: writer, data: { body: '短记', status }, origin: null }),
			403,
			'forbidden',
		);
	const note = await success(
		contract.noteSchema,
		f.request('noteCreate', {
			auth: writer,
			data: { body: '草稿', status: 'draft' },
			origin: null,
		}),
		201,
	);
	expect(note.publishedAt).toBeNull();
	const publisher = `Bearer ${(await f.token(['content:publish'])).token}`;
	await failure(
		f.request('noteCreate', { auth: publisher, data: { body: '短记' } }),
		403,
		'forbidden',
	);
	const both = `Bearer ${(await f.token(['content:write', 'content:publish'])).token}`;
	expect(
		(
			await success(
				contract.noteSchema,
				f.request('noteCreate', { auth: both, data: { body: '短记' }, origin: null }),
				201,
			)
		).status,
	).toBe('published');
});
it('请求体、查询、嵌套字段和无请求体操作均严格校验', async () => {
	const f = await fixture();
	await f.login();
	for (const [pending, field] of [
		[f.request('postCreate', { data: { ...draft, status: 'published' } }), 'status'],
		[
			f.request('noteCreate', {
				data: { body: '短记', images: [{ mediaId: 'xx', alt: '', extra: true }] },
			}),
			'images.0.extra',
		],
		[f.request('postList', { query: '?extra=1' }), 'extra'],
		[f.request('postList', { query: '?limit=1&limit=2' }), 'limit'],
		[f.request('noteList', { query: '?limit=0' }), 'limit'],
		[f.request('stats', { query: '?extra=1' }), 'extra'],
		[f.request('logout', { data: { extra: 1 } }), '$'],
	] as const)
		expect((await failure(pending, 400, 'invalid_input')).fields).toHaveProperty([field]);
});

it('令牌改已发布对象需要发布权限，草稿只需写入权限', async () => {
	const f = await fixture();
	await f.login();
	const writer = `Bearer ${(await f.token(['content:write'])).token}`;
	const both = `Bearer ${(await f.token(['content:write', 'content:publish'])).token}`;
	const post = await success(contract.postSchema, f.request('postCreate', { data: draft }), 201);
	const note = await success(
		contract.noteSchema,
		f.request('noteCreate', { data: { body: '草稿', status: 'draft' } }),
		201,
	);
	const album = await success(
		contract.albumSchema,
		f.request('albumCreate', { data: { title: '草稿' } }),
		201,
	);
	const rev = (
		await success(
			contract.postRevisionListResponseSchema,
			f.request('postRevisionList', { params: { id: post.id } }),
		)
	).items[0];
	for (const [id, update, publish, field] of [
		[post.id, 'postUpdate', 'postPublish', 'body'],
		[note.id, 'noteUpdate', 'notePublish', 'body'],
		[album.id, 'albumUpdate', 'albumPublish', 'title'],
	] as const) {
		const params = { id };
		const edit = (auth: string, value: string, expectedVersion: number) =>
			f.request(update, {
				params,
				auth,
				data: { [field]: value, ...(update === 'postUpdate' && { expectedVersion }) },
			});
		expect((await edit(writer, '改草稿', 1)).status).toBe(200);
		expect(
			(
				await f.request(publish, {
					params,
					...(publish === 'postPublish' && { data: { expectedVersion: 2 } }),
				})
			).status,
		).toBe(200);
		await failure(edit(writer, '改公开内容', 3), 403, 'forbidden');
		expect((await edit(both, '改公开内容', 3)).status).toBe(200);
	}
	const params = { id: post.id, revisionId: rev?.id ?? '' };
	for (const name of ['postRevisionRestore', 'postDelete'] as const) {
		await failure(
			f.request(name, {
				params,
				auth: writer,
				...(name === 'postRevisionRestore' && { data: { expectedVersion: 4 } }),
			}),
			403,
			'forbidden',
		);
		expect(
			(
				await f.request(name, {
					params,
					auth: both,
					...(name === 'postRevisionRestore' && { data: { expectedVersion: 4 } }),
				})
			).status,
		).toBe(name === 'postDelete' ? 204 : 200);
	}
	await success(contract.postSchema, f.request('trashPostRestore', { params, auth: writer }));
	expect((await f.request('postDelete', { params, auth: writer })).status).toBe(204);
});

it.each(['postUpdate', 'postRevisionRestore', 'postDelete'] as const)(
	'定时文章的 %s 拒绝只有写权限的令牌',
	async (name) => {
		const f = await fixture();
		await f.login();
		const auth = `Bearer ${(await f.token(['content:write'])).token}`;
		const { id } = await success(
			contract.postSchema,
			f.request('postCreate', { data: draft }),
			201,
		);
		const { items } = await success(
			contract.postRevisionListResponseSchema,
			f.request('postRevisionList', { params: { id } }),
		);
		const params = { id, revisionId: items[0]?.id ?? '' };
		await success(
			contract.postSchema,
			f.request('postUpdate', { params, auth, data: { expectedVersion: 1, body: '定时稿' } }),
		);
		const scheduled = await success(
			contract.postSchema,
			f.request('postSchedule', {
				params,
				data: { expectedVersion: 2, at: new Date(+f.deps.now() + 1000).toISOString() },
			}),
		);
		await failure(
			f.request(name, {
				params,
				auth,
				...(name !== 'postDelete' && {
					data: { expectedVersion: 3, ...(name === 'postUpdate' && { body: '改稿' }) },
				}),
			}),
			403,
			'forbidden',
		);
		expect(await success(contract.postSchema, f.request('postGet', { params }))).toEqual(scheduled);
	},
);

it('不可恢复的删除只给会话，页面、作品、友链与标签写入受发布权限控制', async () => {
	const f = await fixture();
	await f.login();
	const full = `Bearer ${(await f.token(contract.tokenScopeSchema.options)).token}`;
	for (const name of [
		'noteDelete',
		'albumDelete',
		'projectDelete',
		'friendDelete',
		'pageDelete',
		'mediaDelete',
		'trashPostPurge',
		'tokenDelete',
	] as const)
		await failure(f.request(name, { params: { id: 'id' }, auth: full }), 403, 'forbidden');
	const writer = `Bearer ${(await f.token(['content:write'])).token}`;
	const publisher = `Bearer ${(await f.token(['content:publish'])).token}`;
	for (const [create, update, data] of [
		[
			'pageCreate',
			'pageUpdate',
			{ slug: 'now', title: '此刻', body: '正文', showInNav: true, sort: 0 },
		],
		[
			'projectCreate',
			'projectUpdate',
			{
				name: '作品',
				summary: '',
				url: null,
				repo: null,
				cover: null,
				tags: [],
				state: 'active',
				year: null,
				sort: 0,
			},
		],
		[
			'friendCreate',
			'friendUpdate',
			{ name: '友人', url: 'https://example.com', avatarUrl: null, description: '', sort: 0 },
		],
	] as const) {
		await failure(f.request(create, { auth: writer, data }), 403, 'forbidden');
		const res = await f.request(create, { auth: publisher, data });
		expect(res.status).toBe(201);
		const params = z.object({ id: contract.idSchema }).parse(await res.json());
		await failure(f.request(update, { params, auth: writer, data }), 403, 'forbidden');
		expect(
			(await f.request(update, { params, auth: publisher, data: { ...data, sort: 1 } })).status,
		).toBe(200);
	}
	const data = { from: '甲', to: '乙' };
	await failure(f.request('tagRename', { auth: writer, data }), 403, 'forbidden');
	expect((await f.request('tagRename', { auth: publisher, data })).status).toBe(200);
});
