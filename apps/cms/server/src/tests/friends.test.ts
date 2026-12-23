import * as c from '@bakablog/contract';
import { expect, it, vi } from 'vitest';
import { type Fixture, failure, fixture, readerOrigin, success } from './fixture.ts';

const sample = {
	name: '来访博客',
	url: 'https://example.com/blog',
	description: '写作与旅行',
	email: 'contact@example.com',
};
const receipt = { message: '已收到，等待审核' };
const list = (f: Fixture) =>
	success(c.friendApplicationListResponseSchema, f.request('friendApplicationList'));
const stats = (f: Fixture) => success(c.statsResponseSchema, f.request('stats'));
const submit = (f: Fixture, data: unknown = sample) =>
	success(c.submissionReceivedSchema, f.request('friendApply', { data }));

it('友链申请校验来源与预检，蜜罐只检查外壳，关闭时真实提交被拒', async () => {
	const f = await fixture();
	await f.login();
	const options = (origin: string, method = 'POST', headers = 'content-type') =>
		f.app.request(c.routes.friendApply.path, {
			method: 'OPTIONS',
			headers: {
				Origin: origin,
				'Access-Control-Request-Method': method,
				'Access-Control-Request-Headers': headers,
			},
		});
	const ok = await options(readerOrigin);
	expect(ok.status).toBe(204);
	expect(ok.headers.get('access-control-allow-origin')).toBe(readerOrigin);
	expect(ok.headers.get('access-control-allow-methods')).toBe('POST');
	expect(ok.headers.get('access-control-allow-headers')).toBe('Content-Type');
	expect(ok.headers.has('access-control-allow-credentials')).toBe(false);
	await failure(options('https://other.example.com'), 403, 'forbidden');
	await failure(options(readerOrigin, 'PATCH'), 403, 'forbidden');
	await failure(options(readerOrigin, 'POST', 'authorization'), 403, 'forbidden');
	for (const origin of [null, 'null', 'https://other.example.com']) {
		const res = await f.request('friendApply', { data: sample, origin });
		expect(res.headers.has('access-control-allow-origin')).toBe(false);
		await failure(res, 403, 'forbidden');
	}
	const closed = await fixture({ readerOrigin: '' });
	await failure(closed.request('friendApply', { data: sample }), 403, 'forbidden');
	await failure(
		f.request('friendApply', { data: { subject: '广告', extra: true } }),
		400,
		'invalid_input',
	);
	expect(
		(
			await failure(
				f.request('friendApply', { data: { ...sample, email: '错误' } }),
				400,
				'invalid_input',
			)
		).fields,
	).toHaveProperty('email');
	expect(await submit(f, { subject: '广告', name: 1, email: false })).toEqual(receipt);
	const site = await success(c.siteSettingsSchema, f.request('siteSettingsGet'));
	await success(
		c.siteSettingsSchema,
		f.request('siteSettingsUpdate', { data: { ...site, friendApplyEnabled: false } }),
	);
	await failure(f.request('friendApply', { data: sample }), 403, 'forbidden');
	expect(await submit(f, { subject: ' ' })).toEqual(receipt);
	expect(await list(f)).toEqual({ items: [] });
	expect(f.db.prepare('SELECT count(*) AS n FROM submission_receipts').get()?.n).toBe(0);
	await success(
		c.submissionReceivedSchema,
		f.request('commentSubmit', { data: { postId: null, nickname: '读者', body: '仍能留言' } }),
	);
});

it('代理地址规范化、重复回执、待审上限和滚动额度与留言分开，拒绝和重启不返还额度', async () => {
	const f = await fixture({
		trustedProxyHops: 1,
		commentLimit10m: 1,
		commentLimitDay: 2,
		commentPendingLimit: 1,
	});
	await f.login();
	const forwarded = '192.0.2.8';
	const apply = (name: string, ip = forwarded) =>
		f.request('friendApply', { data: { ...sample, name }, forwarded: ip });
	await failure(apply('甲', 'bad'), 400, 'invalid_input');
	const first = await apply('甲', '::ffff:c000:208');
	expect(first.headers.get('access-control-allow-origin')).toBe(readerOrigin);
	expect(await success(c.submissionReceivedSchema, first)).toEqual(receipt);
	expect(await success(c.submissionReceivedSchema, apply(' 甲 '))).toEqual(receipt);
	await failure(apply('乙'), 429, 'rate_limited');
	expect((await failure(apply('乙', '192.0.2.9'), 429, 'rate_limited')).message).toContain(
		'待审核',
	);
	await success(
		c.submissionReceivedSchema,
		f.request('commentSubmit', { data: { postId: null, nickname: '甲', body: '留言' }, forwarded }),
	);
	expect(await stats(f)).toMatchObject({
		pendingComments: 1,
		pendingFriendApplications: 1,
		pendingChanges: 0,
	});
	expect(
		f.db.prepare('SELECT count(DISTINCT source_hash) AS n FROM submission_receipts').get()?.n,
	).toBe(2);
	const reject = async () => {
		const id = (await list(f)).items[0]?.id ?? '';
		expect((await f.request('friendApplicationReject', { params: { id } })).status).toBe(204);
	};
	await reject();
	await f.restart();
	expect(await success(c.submissionReceivedSchema, apply('甲'))).toEqual(receipt);
	expect(await list(f)).toEqual({ items: [] });
	await failure(apply('乙'), 429, 'rate_limited');
	f.tick(600_000);
	await success(c.submissionReceivedSchema, apply('乙'));
	await reject();
	f.tick(600_000);
	await failure(apply('丙'), 429, 'rate_limited');
	f.tick(86_400_000 - 1_200_000);
	await success(c.submissionReceivedSchema, apply('丙'));
	expect(await stats(f)).toMatchObject({
		pendingComments: 1,
		pendingFriendApplications: 1,
		pendingChanges: 0,
	});
});

it('申请倒序排列，通过时排到末尾，审核只保留正式友链与操作记录，申请邮箱不外流', async () => {
	const logger = { error: vi.fn() };
	const f = await fixture({}, { logger });
	await f.login();
	const others = {
		...sample,
		name: '另一站',
		email: 'second@example.com',
		avatarUrl: 'https://example.com/p.png',
	};
	await submit(f);
	f.tick();
	await submit(f, others);
	await submit(f, { name: '选填', url: sample.url, description: '无邮箱' });
	const { items } = await list(f);
	expect(items).toMatchObject([
		{ name: '选填', avatarUrl: null, email: null },
		others,
		{ ...sample, avatarUrl: null },
	]);
	const first = { id: items[2]?.id ?? '' };
	const second = { id: items[1]?.id ?? '' };
	const third = { id: items[0]?.id ?? '' };
	const checkPrivate = async () => {
		const snapshot = await success(c.exportSnapshotSchema, f.request('exportSnapshot'));
		const activities = await success(c.activityListResponseSchema, f.request('activityList'));
		const raw = JSON.stringify([
			snapshot,
			activities,
			logger.error.mock.calls,
			f.db.prepare('SELECT data FROM friends').all(),
		]);
		for (const email of [sample.email, others.email]) expect(raw).not.toContain(email);
	};
	await checkPrivate();
	expect(await stats(f)).toMatchObject({ pendingFriendApplications: 3, pendingChanges: 0 });
	const approve = (params: { id: string }) =>
		success(c.friendSchema, f.request('friendApplicationApprove', { params }), 201);
	const start = await approve(first);
	expect(start).toMatchObject({ name: sample.name, sort: 0, avatarUrl: null, version: 1 });
	await failure(f.request('friendApplicationReject', { params: first }), 404, 'not_found');
	await success(
		c.friendSchema,
		f.request('friendCreate', {
			data: { name: '中间', url: sample.url, description: '', avatarUrl: null, sort: 12 },
		}),
		201,
	);
	const end = await approve(second);
	expect(end).toMatchObject({
		name: others.name,
		url: others.url,
		avatarUrl: others.avatarUrl,
		description: others.description,
		sort: 13,
		version: 1,
	});
	expect((await f.request('friendApplicationReject', { params: third })).status).toBe(204);
	await failure(f.request('friendApplicationApprove', { params: third }), 404, 'not_found');
	expect((await list(f)).items).toEqual([]);
	expect(await stats(f)).toMatchObject({ pendingFriendApplications: 0, pendingChanges: 3 });
	expect(
		(await success(c.exportSnapshotSchema, f.request('exportSnapshot'))).friends.map((v) => v.name),
	).toEqual([sample.name, '中间', others.name]);
	expect(
		(await success(c.activityListResponseSchema, f.request('activityList'))).items.map(
			(v) => v.action,
		),
	).toEqual(['friend.reject', 'friend.approve', 'friend.create', 'friend.approve', 'auth.login']);
	await checkPrivate();
});

it('收据、申请、友链、审核记录和待同步进度随写入失败一起回滚，日志不带邮箱', async () => {
	const logger = { error: vi.fn() };
	const f = await fixture({}, { logger });
	await f.login();
	f.db.exec(
		"CREATE TEMP TRIGGER fail_receipt BEFORE INSERT ON submission_receipts BEGIN SELECT RAISE(ABORT,'无法保存收据'); END",
	);
	await failure(f.request('friendApply', { data: sample }), 500, 'internal');
	expect((await list(f)).items).toEqual([]);
	f.db.exec('DROP TRIGGER fail_receipt');
	await submit(f);
	const before = await list(f);
	const params = { id: before.items[0]?.id ?? '' };
	f.db.exec(
		"CREATE TEMP TRIGGER fail_action BEFORE INSERT ON activity BEGIN SELECT RAISE(ABORT,'contact@example.com'); END",
	);
	for (const name of ['friendApplicationReject', 'friendApplicationApprove'] as const) {
		await failure(f.request(name, { params }), 500, 'internal');
		expect(await list(f)).toEqual(before);
		expect((await stats(f)).pendingChanges).toBe(0);
		expect((await success(c.friendListResponseSchema, f.request('friendList'))).items).toEqual([]);
	}
	expect(logger.error).toHaveBeenCalledTimes(3);
	expect(JSON.stringify(logger.error.mock.calls)).not.toContain(sample.email);
	f.db.exec('DROP TRIGGER fail_action');
	expect((await f.request('friendApplicationReject', { params })).status).toBe(204);
	expect(f.db.prepare('SELECT * FROM friend_applications').all()).toEqual([]);
	expect(JSON.stringify(f.db.prepare('SELECT data FROM activity').all())).not.toContain(
		sample.email,
	);
});

it('申请的名称和简介达到字符上限时，通过审核仍保留全文', async () => {
	const f = await fixture();
	await f.login();
	const name = '🌸'.repeat(40),
		description = '🌸'.repeat(120);
	await submit(f, { ...sample, name, description });
	const params = { id: (await list(f)).items[0]?.id ?? '' };
	expect(
		await success(c.friendSchema, f.request('friendApplicationApprove', { params }), 201),
	).toMatchObject({ name, description });
});

it('IPv6 一户算一个来源，同一大段另有合计，留言与友链各算各的', async () => {
	const f = await fixture({ trustedProxyHops: 1, commentLimit10m: 1, commentLimitDay: 2 });
	const comment = async (forwarded: string) => {
		const data = { postId: null, nickname: '读者', body: `留言 ${forwarded}` };
		return (await f.request('commentSubmit', { data, forwarded })).status;
	};
	expect(await comment('2001:db8:0:100::1')).toBe(200);
	expect(await comment('2001:db8:0:100:9::1')).toBe(429);
	for (const subnet of ['101', '1a0', '1ff'])
		expect(await comment(`2001:db8:0:${subnet}::1`)).toBe(200);
	expect(await comment('2001:db8:0:102::1')).toBe(429);
	expect(await comment('2001:db8:0:200::1')).toBe(200);
	const friend = await f.request('friendApply', { data: sample, forwarded: '2001:db8:0:102::1' });
	expect(friend.status).toBe(200);
	f.tick(601_000);
	for (const subnet of ['103', '104', '105', '106'])
		expect(await comment(`2001:db8:0:${subnet}::1`)).toBe(200);
	// 十分钟的合计过去了，一天的还在。
	f.tick(601_000);
	expect(await comment('2001:db8:0:107::1')).toBe(429);
	f.tick(86_400_000);
	expect(await comment('2001:db8:0:107::1')).toBe(200);
	for (let i = 0; i < 6; i++) expect(await comment(`192.0.2.${i}`)).toBe(200);
	// 有的代理把端口也写进来，换端口不算换来源。
	expect(await comment('192.0.2.100:4431')).toBe(200);
	expect(await comment('192.0.2.100:4432')).toBe(429);
	expect(await comment('[2001:db8:1::1]:4431')).toBe(200);
	expect(await comment('[2001:db8:1::2]')).toBe(429);
});
