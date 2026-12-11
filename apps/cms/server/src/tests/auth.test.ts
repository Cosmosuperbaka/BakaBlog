import * as contract from '@bakablog/contract';
import { expect, it } from 'vitest';
import { draft, failure, fixture, origin, success } from './fixture.ts';

it('注册本轮契约的每一种方法与路径', async () => {
	const f = await fixture();
	const deferred = new Set([
		'deploySettingsGet',
		'deploySettingsUpdate',
		'deployList',
		'deployTrigger',
	]);
	const expected = Object.entries(contract.routes)
		.filter(([name]) => !deferred.has(name))
		.map(([, r]) => `${r.method} ${r.path}`);
	expect(f.app.routes.map((r) => `${r.method} ${r.path}`).sort()).toEqual(expected.sort());
	await failure(f.request('deployList'), 404, 'not_found');
});
it('所有受保护的路由拒绝匿名请求', async () => {
	const f = await fixture();
	for (const [name, r] of Object.entries(contract.routes)) {
		if (r.access === 'public' || name.startsWith('deploy')) continue;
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
	});
	for (const badOrigin of [null, 'https://other.example.com', 'null']) {
		await failure(f.request('postCreate', { data: draft, origin: badOrigin }), 403, 'forbidden');
	}
	await success(contract.postSchema, f.request('postCreate', { data: draft, origin }), 201);
	const logout = await f.request('logout');
	expect(logout.headers.get('set-cookie')).toContain('Max-Age=0');
	expect(await success(contract.sessionResponseSchema, logout)).toEqual({ authenticated: false });
	expect(await success(contract.sessionResponseSchema, f.request('session'))).toEqual({
		authenticated: false,
	});
	await failure(f.request('stats'), 401, 'unauthenticated');
});
it('失败窗口限制登录，注入时钟可推进到下一窗口及会话过期点', async () => {
	const f = await fixture();
	for (let i = 0; i < 5; i++)
		await failure(f.request('login', { data: { password: '错误' } }), 401, 'unauthenticated');
	await failure(f.request('login', { data: { password: '测试用密码' } }), 429, 'rate_limited');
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
