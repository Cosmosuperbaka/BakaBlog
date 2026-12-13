import * as c from '@bakablog/contract';
import { expect, it, vi } from 'vitest';
import { draft, failure, fixture, success } from './fixture.ts';

const origin = 'https://hooks.example.com';
const settings = { autoDeploy: true, hookUrl: `${origin}/private` };
it('只有会话能配置钩子，触发受来源限制并记录成功与失败', async () => {
	const upstream = vi
		.fn<typeof fetch>()
		.mockResolvedValueOnce(new Response(null, { status: 202 }))
		.mockRejectedValueOnce(new Error(settings.hookUrl));
	const f = await fixture(
		{ hookOrigins: [origin, 'http://hooks.example.com'] },
		{ fetch: upstream },
	);
	await f.login();
	await failure(f.request('deployTrigger'), 409, 'conflict');
	const auth = `Bearer ${(await f.token(['site:deploy'])).token}`;
	await failure(f.request('deploySettingsGet', { auth }), 403, 'forbidden');
	await failure(f.request('deploySettingsUpdate', { auth, data: settings }), 403, 'forbidden');
	for (const hookUrl of [
		'http://hooks.example.com',
		'https://other.example.com',
		'https://user@hooks.example.com',
	]) {
		await failure(
			f.request('deploySettingsUpdate', { data: { ...settings, hookUrl } }),
			400,
			'invalid_input',
		);
	}
	await success(c.deploySettingsSchema, f.request('deploySettingsUpdate', { data: settings }));
	const first = await success(c.deployRecordSchema, f.request('deployTrigger', { auth }));
	expect(first).toMatchObject({ actor: '发文助手', ok: true, httpStatus: 202, trigger: 'manual' });
	const last = await success(c.deployRecordSchema, f.request('deployTrigger'));
	expect(last).toMatchObject({ actor: '管理界面', ok: false, httpStatus: null });
	expect(last.message).not.toContain(settings.hookUrl);
	expect((await success(c.deployListResponseSchema, f.request('deployList'))).items).toEqual([
		last,
		first,
	]);
	const [url, init] = upstream.mock.calls[0] ?? [];
	expect(String(url)).toBe(settings.hookUrl);
	expect(init).toMatchObject({
		method: 'POST',
		redirect: 'error',
		signal: expect.any(AbortSignal),
	});
	expect(init?.body).toBeUndefined();
});
it('提交后合并公开变更，失败保留待部署状态，新变更不会被在途请求覆盖', async () => {
	const jobs = new Set<() => Promise<void>>();
	const upstream = vi
		.fn<typeof fetch>()
		.mockResolvedValueOnce(new Response(null, { status: 503 }))
		.mockResolvedValueOnce(new Response());
	const f = await fixture(
		{ hookOrigins: [origin] },
		{
			fetch: upstream,
			schedule: (job, delay) => {
				if (delay === 86400000) return () => {};
				expect(delay).toBe(1000);
				jobs.add(job);
				return () => {
					jobs.delete(job);
				};
			},
		},
	);
	const flush = async () => {
		expect(jobs.size).toBe(1);
		const [job] = jobs;
		jobs.clear();
		f.tick();
		await job?.();
	};
	const stats = () => success(c.statsResponseSchema, f.request('stats'));
	await f.login();
	await f.request('deploySettingsUpdate', { data: settings });
	const post = await success(c.postSchema, f.request('postCreate', { data: draft }), 201);
	const params = { id: post.id };
	expect(jobs.size).toBe(0);
	await success(c.postSchema, f.request('postPublish', { data: { expectedVersion: 1 }, params }));
	await success(
		c.postSchema,
		f.request('postUpdate', { params, data: { expectedVersion: 2, body: '修改' } }),
	);
	expect(upstream).not.toHaveBeenCalled();
	expect((await stats()).pendingDeploy).toBe(true);
	await flush();
	expect(await stats()).toMatchObject({
		pendingDeploy: true,
		lastDeploy: { ok: false, httpStatus: 503, trigger: 'publish' },
	});
	await success(c.noteSchema, f.request('noteCreate', { data: { body: '短记' } }), 201);
	await flush();
	expect((await stats()).pendingDeploy).toBe(false);
	let accepted!: () => void;
	const started = Promise.withResolvers<void>();
	upstream.mockImplementationOnce(
		() =>
			new Promise((resolve) => {
				accepted = () => resolve(new Response());
				started.resolve();
			}),
	);
	const pending = f.request('deployTrigger');
	await started.promise;
	await success(c.postSchema, f.request('postUnpublish', { params }));
	accepted();
	await pending;
	expect((await stats()).pendingDeploy).toBe(true);
	// 在途请求成功只确认了旧序号。模拟丢失刚才排入内存的撤回钩子。
	jobs.clear();
	upstream.mockResolvedValueOnce(new Response());
	await f.restart({ abrupt: true });
	await flush();
	expect((await stats()).pendingDeploy).toBe(false);
	expect(upstream).toHaveBeenCalledTimes(4);
});

it('正常关闭会发出已排队的钩子，清理旧记录后仍保留成功进度', async () => {
	const upstream = vi
		.fn<typeof fetch>()
		.mockResolvedValueOnce(new Response(null, { status: 200 }))
		.mockResolvedValue(new Response(null, { status: 503 }));
	const f = await fixture({ hookOrigins: [origin] }, { fetch: upstream, schedule: () => () => {} });
	await f.login();
	await f.request('deploySettingsUpdate', { data: settings });
	await success(c.noteSchema, f.request('noteCreate', { data: { body: '短记' } }), 201);
	await f.app.close();
	expect(upstream).toHaveBeenCalledTimes(1);
	for (let i = 0; i < 100; i++) await success(c.deployRecordSchema, f.request('deployTrigger'));
	const { items } = await success(c.deployListResponseSchema, f.request('deployList'));
	expect(items).toHaveLength(100);
	expect(items.every((item) => !item.ok)).toBe(true);
	expect(await success(c.statsResponseSchema, f.request('stats'))).toMatchObject({
		pendingDeploy: false,
		lastDeploy: items[0],
	});
});

it('定时发布已提交但队列随进程丢失时，重启以设定人补发一次', async () => {
	const upstream = vi.fn<typeof fetch>().mockResolvedValue(new Response());
	const f = await fixture({ hookOrigins: [origin] }, { fetch: upstream });
	await f.login();
	await success(c.deploySettingsSchema, f.request('deploySettingsUpdate', { data: settings }));
	const auth = `Bearer ${(await f.token(['content:publish'])).token}`;
	const { id } = await success(c.postSchema, f.request('postCreate', { data: draft }), 201);
	const params = { id };
	await success(
		c.postSchema,
		f.request('postSchedule', {
			params,
			auth,
			data: { expectedVersion: 1, at: new Date(+f.deps.now() + 50).toISOString() },
		}),
	);
	await f.advance(50);
	expect((await success(c.postSchema, f.request('postGet', { params }))).status).toBe('published');
	expect(upstream).not.toHaveBeenCalled();
	await f.restart({ abrupt: true });
	await f.advance(1000);
	expect((await success(c.deployListResponseSchema, f.request('deployList'))).items).toMatchObject([
		{ actor: '发文助手', trigger: 'schedule', ok: true },
	]);
	await f.restart();
	await f.advance(1000);
	expect(upstream).toHaveBeenCalledTimes(1);
});

it.each([202, 503])('重启补发等待期间手动部署返回 %i，发送前复核送达进度', async (status) => {
	const upstream = vi
		.fn<typeof fetch>()
		.mockResolvedValueOnce(new Response(null, { status }))
		.mockResolvedValue(new Response());
	const f = await fixture({ hookOrigins: [origin] }, { fetch: upstream });
	await f.login();
	await success(c.deploySettingsSchema, f.request('deploySettingsUpdate', { data: settings }));
	await success(c.noteSchema, f.request('noteCreate', { data: { body: '公开短记' } }), 201);
	await f.restart({ abrupt: true });
	await f.advance(500);
	await success(c.deployRecordSchema, f.request('deployTrigger'));
	await f.advance(500);
	expect(upstream).toHaveBeenCalledTimes(status === 202 ? 1 : 2);
	const { items } = await success(c.deployListResponseSchema, f.request('deployList'));
	expect(items.map((record) => record.trigger)).toEqual(
		status === 202 ? ['manual'] : ['publish', 'manual'],
	);
});

it('关闭自动部署时不补发，失败留待重启，只有手动重建的改动不会触发补发', async () => {
	const upstream = vi
		.fn<typeof fetch>()
		.mockResolvedValueOnce(new Response(null, { status: 503 }))
		.mockResolvedValue(new Response());
	const f = await fixture({ hookOrigins: [origin] }, { fetch: upstream });
	await f.login();
	await success(
		c.deploySettingsSchema,
		f.request('deploySettingsUpdate', { data: { ...settings, autoDeploy: false } }),
	);
	await success(c.noteSchema, f.request('noteCreate', { data: { body: '一条短记' } }), 201);
	await f.restart();
	await f.advance(1000);
	expect(upstream).not.toHaveBeenCalled();
	await success(c.deploySettingsSchema, f.request('deploySettingsUpdate', { data: settings }));
	for (let i = 0; i < 2; i++) {
		await f.restart();
		await f.advance(1000);
		expect(upstream).toHaveBeenCalledTimes(i + 1);
	}
	const site = await success(c.siteSettingsSchema, f.request('siteSettingsGet'));
	await success(
		c.siteSettingsSchema,
		f.request('siteSettingsUpdate', { data: { ...site, subtitle: '手动重建' } }),
	);
	await f.restart();
	await f.advance(1000);
	expect(upstream).toHaveBeenCalledTimes(2);
	expect((await success(c.statsResponseSchema, f.request('stats'))).pendingDeploy).toBe(true);
});
