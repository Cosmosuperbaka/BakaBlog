import { spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import * as contract from '@bakablog/contract';
import { expect, it, vi } from 'vitest';
import { z } from 'zod';
import { hashPassword, verifyPassword } from '../password.ts';
import { cheap, draft, failure, fixture, origin, readerOrigin, success } from './fixture.ts';

vi.mock('../password.ts', async (original) => {
	const password = await original<typeof import('../password.ts')>();
	return { ...password, verifyPassword: vi.fn(password.verifyPassword) };
});

it('注册本轮契约的每一种方法与路径', async () => {
	const f = await fixture();
	const expected = Object.values(contract.routes).map((r) => `${r.method} ${r.path}`);
	// 后一条是给所有回应定缓存的那一道。
	expected.push(`ALL ${contract.MCP_PATH}`, 'ALL /*');
	expect(f.app.routes.map((r) => `${r.method} ${r.path}`).sort()).toEqual(expected.sort());
});
it('所有受保护的路由拒绝匿名请求', async () => {
	const f = await fixture();
	for (const [name, r] of Object.entries(contract.routes)) {
		if (r.access === 'public') continue;
		await failure(
			f.request(name as contract.RouteName, {
				params: { id: 'unknown', revisionId: 'unknown', slug: 'unknown', key: 'about' },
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

/** 从指定来源登录一次。cookie 是这台设备带着的凭据。 */
function attempts(f: Awaited<ReturnType<typeof fixture>>) {
	return (peer: string, password = '错误', cookie = 'none=1') =>
		f.request('login', { peer, auth: cookie, data: { password } });
}
const right = '测试用密码';
/** 登录成功后浏览器里存下的那几个 Cookie。 */
const jar = (response: Response) =>
	response.headers
		.getSetCookie()
		.map((item) => item.split(';')[0])
		.join('; ');

it('别人换着地址乱试用完陌生来源的次数，锁不住登录过的浏览器', async () => {
	const f = await fixture();
	const login = attempts(f);
	const first = await login('192.0.2.1', right);
	expect(first.status).toBe(200);
	expect(first.headers.getSetCookie()[1]).toMatch(
		/^__Host-bakablog-device=\S+; Max-Age=15552000; Path=\/; HttpOnly; Secure; SameSite=Lax$/,
	);
	const device = jar(first);
	const answers = [];
	for (let i = 0; i < 60; i++) answers.push((await login(`198.51.100.${i % 20}`)).status);
	expect(answers.filter((status) => status === 401)).toHaveLength(50);
	expect(answers.slice(50)).toEqual(Array(10).fill(429));
	expect((await login('203.0.113.1', right)).status).toBe(429);
	expect((await login('203.0.113.1', right, '__Host-bakablog-device=forged')).status).toBe(429);
	expect((await login('203.0.113.1', '错误', device)).status).toBe(401);
	const again = await login('203.0.113.1', right, device);
	expect(again.status).toBe(200);
	// 设备凭据沿用原来的，有效期重新算。
	expect(jar(again).split('; ')[1]).toBe(device.split('; ')[1]);
	// 退出只结束会话，这台设备仍然登录得进去。
	await f.request('logout', { auth: jar(again) });
	expect((await login('203.0.113.1', right, device)).status).toBe(200);
	// 站主登录成功，不会顺手把别人的次数清掉。
	expect((await login('203.0.113.1', right)).status).toBe(429);
});

it('换口令或重新生成散列后，旧的会话和设备凭据都失效', async () => {
	const f = await fixture();
	const login = attempts(f);
	const old = jar(await login('192.0.2.1', right));
	const stats = async (auth: string) => (await f.request('stats', { auth })).status;
	await f.restart();
	expect(await stats(old)).toBe(200);
	f.deps.config.passwordHash = await hashPassword(right, cheap);
	await f.restart();
	expect(await stats(old)).toBe(401);
	const next = await login('192.0.2.1', right, old);
	expect(next.status).toBe(200);
	expect(jar(next).split('; ')[1]).not.toBe(old.split('; ')[1]);
	expect(await stats(jar(next))).toBe(200);
});

it('构建前台的令牌只取得到公开内容的快照，别的令牌取不到', async () => {
	const f = await fixture();
	await f.login();
	const build = `Bearer ${(await f.token(['site:build'])).token}`;
	await success(contract.exportSnapshotSchema, f.request('exportSnapshot', { auth: build }));
	for (const [name, { access }] of Object.entries(contract.routes)) {
		if (access === 'public' || access === 'site:build') continue;
		const params = { id: 'unknown', revisionId: 'unknown', slug: 'unknown', key: 'about' };
		const send = f.request(name as contract.RouteName, { params, auth: build });
		await failure(send, 403, 'forbidden');
	}
	const agent = `Bearer ${(await f.token(['content:read'])).token}`;
	await failure(f.request('exportSnapshot', { auth: agent }), 403, 'forbidden');
});

it('哈希里写着算它的代价，调高以后旧的照样能验证；格式不对就不启动', async () => {
	const { verifyPassword: verify } =
		await vi.importActual<typeof import('../password.ts')>('../password.ts');
	const strong = await hashPassword(right);
	expect(strong).toMatch(/^scrypt:32768:8:3:[0-9a-f]{32}:[0-9a-f]{128}$/);
	for (const hash of [strong, await hashPassword(right, cheap)]) {
		expect(await verify(right, hash)).toBe(true);
		expect(await verify(`${right}。`, hash)).toBe(false);
	}
	for (const passwordHash of ['', right, strong.slice(0, -1), strong.replaceAll(':', '$')])
		await expect(fixture({ passwordHash })).rejects.toThrow('重新生成');
});

it('生成哈希的工具不收太短和太长的口令', () => {
	const run = (typed: string) =>
		spawnSync(process.execPath, ['src/cli/hash-password.ts'], {
			cwd: join(import.meta.dirname, '../..'),
			input: `${typed}\n`,
			encoding: 'utf8',
		});
	expect(run('一共只有十一个字的口令')).toMatchObject({ status: 1, stdout: '' });
	expect(run('一共只有十一个字的口令').stderr).toContain('至少 12 个字符');
	expect(run('长'.repeat(201))).toMatchObject({ status: 1, stdout: '' });
	const made = run('正好凑够了十二个字的口令');
	expect(made.status).toBe(0);
	expect(made.stdout).toMatch(/^scrypt:32768:8:3:[0-9a-f]{32}:[0-9a-f]{128}\n$/);
});

it('登录请求只收得下一句口令，大段内容直接拒绝', async () => {
	const f = await fixture();
	const login = attempts(f);
	expect((await login('192.0.2.1', '长'.repeat(200))).status).toBe(401);
	expect((await login('192.0.2.1', '长'.repeat(2000))).status).toBe(413);
});

it('一个来源五次，说清楚还要等多久；别的来源不受影响，登录成功只清自己的', async () => {
	const f = await fixture();
	const login = attempts(f);
	for (let i = 0; i < 5; i++) {
		expect((await login('192.0.2.1')).status).toBe(401);
		f.tick(60_000);
	}
	const locked = await login('192.0.2.1', right);
	expect(locked.headers.get('retry-after')).toBe('600');
	expect((await failure(Promise.resolve(locked), 429, 'rate_limited')).message).toBe(
		'登录暂时锁住了，请 10 分钟后再试',
	);
	expect((await login('192.0.2.2')).status).toBe(401);
	expect((await login('192.0.2.2', right)).status).toBe(200);
	expect((await login('192.0.2.1', right)).status).toBe(429);
	f.tick(599_999);
	expect((await login('192.0.2.1', right)).headers.get('retry-after')).toBe('1');
	f.tick(1);
	expect((await login('192.0.2.1', right)).status).toBe(200);
	expect(f.db.prepare('SELECT count(*) AS n FROM login_attempts').get()?.n).toBe(0);
});

it('登录过的设备也只有五次，半年没用就当作陌生来源', async () => {
	const f = await fixture();
	const login = attempts(f);
	const device = jar(await login('192.0.2.1', right));
	for (let i = 0; i < 5; i++)
		expect((await login(`192.0.2.${i}`, '错误', device)).status).toBe(401);
	expect((await login('192.0.2.9', right, device)).status).toBe(429);
	expect((await login('192.0.2.9', right)).status).toBe(200);
	f.tick(180 * 24 * 3600 * 1000);
	for (let i = 0; i < 5; i++) await login('192.0.2.1');
	expect((await login('192.0.2.1', right, device)).status).toBe(429);
	await login('192.0.2.2', right);
	expect(f.db.prepare('SELECT count(*) AS n FROM login_devices').get()?.n).toBe(1);
});

it('同一个 IPv6 网段算一个来源，换网段才算新的；取不到来源时按直连地址算', async () => {
	const f = await fixture({ trustedProxyHops: 1 });
	const login = (forwarded?: string, peer = '192.0.2.1', password = '错误') =>
		f.request('login', { peer, data: { password }, ...(forwarded && { forwarded }) });
	for (const address of [
		'2001:db8:0:1::1',
		'2001:db8:0:1:ffff::',
		'2001:DB8::1:0:0:0:2',
		'2001:db8:0:1::3',
		'2001:db8:0:1:2:3:4:5',
	])
		expect((await login(address)).status).toBe(401);
	expect((await login('2001:db8:0:1::9', undefined, right)).status).toBe(429);
	expect((await login('2001:db8:0:2::1')).status).toBe(401);
	for (let i = 1; i < 6; i++) expect((await login(`2001::${i}:2:3:4`)).status).toBe(401);
	expect((await login('2001::6:2:3:4')).status).toBe(429);
	for (let i = 0; i < 5; i++) expect((await login()).status).toBe(401);
	expect((await login('bad')).status).toBe(429);
	expect((await login(undefined, '192.0.2.2', right)).status).toBe(200);
});

it('口令校验排队进行，同时来几个也一次只算一个', async () => {
	const f = await fixture({}, { logger: { error: vi.fn() } });
	const login = attempts(f);
	let running = 0;
	let most = 0;
	vi.mocked(verifyPassword).mockImplementation(async (password) => {
		most = Math.max(most, ++running);
		await new Promise(setImmediate);
		running--;
		if (password === '出错') throw new Error('校验出错');
		return password === right;
	});
	try {
		const answers = await Promise.all(
			['错误', '出错', right].map((password, i) => login(`192.0.2.${i}`, password)),
		);
		expect(answers.map((response) => response.status)).toEqual([401, 500, 200]);
		expect(most).toBe(1);
	} finally {
		vi.mocked(verifyPassword).mockReset();
	}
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
it('请求体、查询、嵌套字段和无请求体操作均严格校验', async () => {
	const f = await fixture();
	await f.login();
	for (const [pending, field] of [
		[f.request('postCreate', { data: { ...draft, status: 'published' } }), 'status'],
		[
			f.request('postCreate', {
				data: { ...draft, cover: { mediaId: 'xx', alt: '', extra: true } },
			}),
			'cover.extra',
		],
		[f.request('postCreate', { data: { ...draft, origin: 'agent' } }), 'origin'],
		[f.request('postList', { query: '?extra=1' }), 'extra'],
		[f.request('postList', { query: '?limit=1&limit=2' }), 'limit'],
		[f.request('postList', { query: '?limit=0' }), 'limit'],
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
	const rev = (
		await success(
			contract.postRevisionListResponseSchema,
			f.request('postRevisionList', { params: { id: post.id } }),
		)
	).items[0];
	const params = { id: post.id, revisionId: rev?.id ?? '' };
	const edit = (auth: string, value: string, expectedVersion: number) =>
		f.request('postUpdate', {
			params,
			auth,
			data: { body: value, expectedVersion },
		});
	expect((await edit(writer, '改草稿', 1)).status).toBe(200);
	expect(
		(
			await f.request('postPublish', {
				params,
				data: { expectedVersion: 2 },
			})
		).status,
	).toBe(200);
	await failure(edit(writer, '改公开内容', 3), 403, 'forbidden');
	expect((await edit(both, '改公开内容', 3)).status).toBe(200);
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

it('不可恢复的删除与申请审核只给会话，关于页和友链的写入需要发布权限', async () => {
	const f = await fixture();
	await f.login();
	const full = `Bearer ${(await f.token(contract.tokenScopeSchema.options)).token}`;
	for (const name of [
		'friendApplicationList',
		'friendApplicationApprove',
		'friendApplicationReject',
		'friendDelete',
		'mediaDelete',
		'trashPostPurge',
		'tokenDelete',
	] as const)
		await failure(f.request(name, { params: { id: 'id' }, auth: full }), 403, 'forbidden');
	const writer = `Bearer ${(await f.token(['content:write'])).token}`;
	const publisher = `Bearer ${(await f.token(['content:publish'])).token}`;
	const about = { body: '简介', expectedVersion: 1 };
	await failure(f.request('aboutUpdate', { auth: writer, data: about }), 403, 'forbidden');
	await success(contract.aboutSchema, f.request('aboutUpdate', { auth: publisher, data: about }));
	const data = {
		name: '友人',
		url: 'https://example.com',
		avatarUrl: null,
		description: '',
		sort: 0,
	};
	await failure(f.request('friendCreate', { auth: writer, data }), 403, 'forbidden');
	const res = await f.request('friendCreate', { auth: publisher, data });
	expect(res.status).toBe(201);
	const params = z.object({ id: contract.idSchema }).parse(await res.json());
	await failure(f.request('friendUpdate', { params, auth: writer, data }), 403, 'forbidden');
	expect(
		(
			await f.request('friendUpdate', {
				params,
				auth: publisher,
				data: { ...data, expectedVersion: 1, sort: 1 },
			})
		).status,
	).toBe(200);
});
