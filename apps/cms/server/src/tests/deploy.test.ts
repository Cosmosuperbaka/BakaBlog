import * as c from '@bakablog/contract';
import { expect, it, vi } from 'vitest';
import { draft, failure, fixture, success } from './fixture.ts';

const origin = 'https://hooks.example.com';
const settings = { autoDeploy: true, hookUrl: `${origin}/private` };
it('只有会话能配置钩子，触发受来源限制并记录成功与失败', async () => {
	const upstream = vi
		.fn<typeof fetch>()
		.mockResolvedValueOnce(new Response(null, { status: 202 }))
		.mockRejectedValueOnce(new Error(settings.hookUrl))
		.mockResolvedValueOnce(new Response(settings.hookUrl, { status: 404 }))
		.mockResolvedValueOnce(new Response(settings.hookUrl, { status: 502 }));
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
	expect(last.message).toContain('没有连上平台');
	const refused = await success(c.deployRecordSchema, f.request('deployTrigger'));
	expect(refused).toMatchObject({ ok: false, httpStatus: 404 });
	expect(refused.message).toContain('钩子地址可能已经失效');
	const broken = await success(c.deployRecordSchema, f.request('deployTrigger'));
	expect(broken).toMatchObject({ ok: false, httpStatus: 502 });
	expect(broken.message).toContain('稍后再试');
	const { items } = await success(c.deployListResponseSchema, f.request('deployList'));
	expect(items).toEqual([broken, refused, last, first]);
	expect(JSON.stringify(items)).not.toContain(settings.hookUrl);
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
	expect((await stats()).pendingChanges).toBe(1);
	await flush();
	expect(await stats()).toMatchObject({
		pendingChanges: 1,
		lastDeploy: { ok: false, httpStatus: 503, trigger: 'publish' },
	});
	await success(
		c.postSchema,
		f.request('postUpdate', { params, data: { expectedVersion: 3, body: '再次修改' } }),
	);
	await flush();
	expect((await stats()).pendingChanges).toBe(0);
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
	expect((await stats()).pendingChanges).toBe(1);
	// 在途请求成功只确认了旧序号。模拟丢失刚才排入内存的撤回钩子。
	jobs.clear();
	upstream.mockResolvedValueOnce(new Response());
	await f.restart({ abrupt: true });
	await flush();
	expect((await stats()).pendingChanges).toBe(0);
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
	const { id } = await success(c.postSchema, f.request('postCreate', { data: draft }), 201);
	await success(
		c.postSchema,
		f.request('postPublish', { params: { id }, data: { expectedVersion: 1 } }),
	);
	await f.app.close();
	expect(upstream).toHaveBeenCalledTimes(1);
	for (let i = 0; i < 100; i++) await success(c.deployRecordSchema, f.request('deployTrigger'));
	const { items } = await success(c.deployListResponseSchema, f.request('deployList'));
	expect(items).toHaveLength(100);
	expect(items.every((item) => !item.ok)).toBe(true);
	expect(await success(c.statsResponseSchema, f.request('stats'))).toMatchObject({
		pendingChanges: 0,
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
	const { id } = await success(c.postSchema, f.request('postCreate', { data: draft }), 201);
	await success(
		c.postSchema,
		f.request('postPublish', { params: { id }, data: { expectedVersion: 1 } }),
	);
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
	const { id } = await success(c.postSchema, f.request('postCreate', { data: draft }), 201);
	await success(
		c.postSchema,
		f.request('postPublish', { params: { id }, data: { expectedVersion: 1 } }),
	);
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
	expect((await success(c.statsResponseSchema, f.request('stats'))).pendingChanges).toBe(1);
});

it('未同步改动按公开对象合并，草稿、未到期定时、同值保存和待审记录都不计入', async () => {
	const hook = vi.fn<typeof fetch>().mockImplementation(async () => new Response());
	const f = await fixture({ hookOrigins: [origin] }, { fetch: hook });
	await f.login();
	await success(c.deploySettingsSchema, f.request('deploySettingsUpdate', { data: settings }));
	const pending = async () =>
		(await success(c.statsResponseSchema, f.request('stats'))).pendingChanges;
	const post = await success(c.postSchema, f.request('postCreate', { data: draft }), 201);
	const params = { id: post.id };
	const change = (name: c.RouteName, data?: unknown) =>
		success(c.postSchema, f.request(name, { params, data }));
	await change('postUpdate', { expectedVersion: 1, body: '草稿' });
	await change('postSchedule', { expectedVersion: 2, at: '2026-06-01T00:00:00Z' });
	await change('postUpdate', { expectedVersion: 3, title: '待发布' });
	await change('postUnpublish');
	expect((await f.request('postDelete', { params })).status).toBe(204);
	const restored = await change('trashPostRestore');
	await success(
		c.writingGuideSchema,
		f.request('writingGuideUpdate', { data: { conventions: '约定' } }),
	);
	await success(
		c.submissionReceivedSchema,
		f.request('commentSubmit', { data: { postId: null, nickname: '读者', body: '待审' } }),
	);
	await success(
		c.submissionReceivedSchema,
		f.request('friendApply', {
			data: { name: '读者', url: 'https://example.com', description: '投稿' },
		}),
	);
	await f.advance(1000);
	expect(await pending()).toBe(0);
	const about = (body: string, expectedVersion: number) =>
		success(c.aboutSchema, f.request('aboutUpdate', { data: { body, expectedVersion } }));
	await about('作者', 1);
	await about('作者简介', 2);
	expect(await pending()).toBe(1);
	const site = await success(c.siteSettingsSchema, f.request('siteSettingsGet'));
	for (const title of ['甲', '乙'])
		await success(
			c.siteSettingsSchema,
			f.request('siteSettingsUpdate', { data: { ...site, title } }),
		);
	expect(await pending()).toBe(2);
	const application = (
		await success(c.friendApplicationListResponseSchema, f.request('friendApplicationList'))
	).items[0];
	const friend = await success(
		c.friendSchema,
		f.request('friendApplicationApprove', { params: { id: application?.id ?? '' } }),
		201,
	);
	const updateFriend = (expectedVersion: number) =>
		success(
			c.friendSchema,
			f.request('friendUpdate', {
				params: { id: friend.id },
				data: {
					name: '友人',
					url: friend.url,
					description: '',
					avatarUrl: null,
					sort: 1,
					expectedVersion,
				},
			}),
		);
	await updateFriend(1);
	expect(await pending()).toBe(3);
	await f.advance(1000);
	expect(hook).not.toHaveBeenCalled();
	await success(c.deployRecordSchema, f.request('deployTrigger'));
	await about('作者简介', 3);
	await updateFriend(2);
	await success(
		c.siteSettingsSchema,
		f.request('siteSettingsUpdate', { data: { ...site, title: '乙' } }),
	);
	expect(await pending()).toBe(0);
	expect((await f.request('friendDelete', { params: { id: friend.id } })).status).toBe(204);
	await f.advance(1000);
	expect(hook).toHaveBeenCalledTimes(1);
	expect(await pending()).toBe(1);
	const published = await change('postPublish', { expectedVersion: restored.version });
	const edited = await change('postUpdate', {
		expectedVersion: published.version,
		title: '公开修订',
	});
	expect(await pending()).toBe(2);
	await f.advance(1000);
	expect(hook).toHaveBeenCalledTimes(2);
	expect(await pending()).toBe(0);
	await change('postUpdate', { expectedVersion: edited.version, title: edited.title });
	expect(await pending()).toBe(0);
	await change('postUnpublish');
	expect(await pending()).toBe(1);
	await f.advance(1000);
	expect(await pending()).toBe(0);
	expect((await f.request('postDelete', { params })).status).toBe(204);
	expect((await f.request('trashPostPurge', { params })).status).toBe(204);
	expect(await pending()).toBe(0);
});

it('部署在途重改同一对象，成功只清除已发送的其他对象，较旧请求晚到也不误清', async () => {
	const older = Promise.withResolvers<Response>(),
		newer = Promise.withResolvers<Response>();
	const hook = vi
		.fn<typeof fetch>()
		.mockReturnValueOnce(older.promise)
		.mockReturnValueOnce(newer.promise);
	const f = await fixture({ hookOrigins: [origin] }, { fetch: hook });
	await f.login();
	await success(
		c.deploySettingsSchema,
		f.request('deploySettingsUpdate', { data: { ...settings, autoDeploy: false } }),
	);
	const pending = async () =>
		(await success(c.statsResponseSchema, f.request('stats'))).pendingChanges;
	const edit = (expectedVersion: number) =>
		success(
			c.aboutSchema,
			f.request('aboutUpdate', { data: { expectedVersion, body: String(expectedVersion) } }),
		);
	const site = await success(c.siteSettingsSchema, f.request('siteSettingsGet'));
	await success(
		c.siteSettingsSchema,
		f.request('siteSettingsUpdate', { data: { ...site, title: '重建' } }),
	);
	await edit(1);
	expect(await pending()).toBe(2);
	const first = f.request('deployTrigger');
	await vi.waitFor(() => expect(hook).toHaveBeenCalledTimes(1));
	await edit(2);
	const second = f.request('deployTrigger');
	await vi.waitFor(() => expect(hook).toHaveBeenCalledTimes(2));
	await edit(3);
	newer.resolve(new Response());
	await success(c.deployRecordSchema, second);
	expect(await pending()).toBe(1);
	older.resolve(new Response());
	await success(c.deployRecordSchema, first);
	await f.restart();
	expect(await pending()).toBe(1);
	expect(f.db.prepare('SELECT kind FROM pending_changes').all()).toEqual([{ kind: 'about' }]);
});
