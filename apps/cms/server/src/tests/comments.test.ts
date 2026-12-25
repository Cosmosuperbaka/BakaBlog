import { createHmac } from 'node:crypto';
import { once } from 'node:events';
import * as c from '@bakablog/contract';
import { serve } from '@hono/node-server';
import { expect, it, vi } from 'vitest';
import {
	commentHashKey,
	draft,
	type Fixture,
	failure,
	fixture,
	origin,
	readerOrigin,
	success,
} from './fixture.ts';

const sample = { postId: null, nickname: '读者', body: '留言' };
const receipt = { message: '已收到，等待审核' };
type Options = NonNullable<Parameters<Fixture['request']>[1]>;
async function counts(response: Response | Promise<Response>) {
	const result = await response;
	expect(result.status).toBe(200);
	return result.json();
}
function submit(f: Fixture, fields: Partial<c.CommentSubmit> = {}, options: Options = {}) {
	return f.request('commentSubmit', { data: { ...sample, ...fields }, ...options });
}
function list(f: Fixture, query = '') {
	return success(c.commentListResponseSchema, f.request('commentList', { query }));
}
function snapshot(f: Fixture) {
	return success(c.exportSnapshotSchema, f.request('exportSnapshot'));
}
async function newest(f: Fixture) {
	const item = (await list(f)).items[0];
	if (!item) throw new Error('缺少测试留言');
	return item.id;
}
function status(f: Fixture, id: string, status: c.CommentStatus) {
	return f.request('commentStatus', { params: { id }, data: { status } });
}
async function thread(f: Fixture, postId: string | null) {
	await success(c.submissionReceivedSchema, submit(f, { postId }));
	const root = await newest(f);
	expect((await status(f, root, 'approved')).status).toBe(204);
	await success(c.submissionReceivedSchema, submit(f, { postId, parentId: root }));
	return { root, child: await newest(f) };
}

it('Node HTTP 适配器提供真实连接地址，未配置前台来源时关闭读者入口', async () => {
	const f = await fixture({ commentLimit10m: 1 });
	const server = serve({ fetch: f.app.fetch, hostname: '127.0.0.1', port: 0 });
	try {
		if (!server.listening) await once(server, 'listening');
		const socket = server.address();
		if (!socket || typeof socket === 'string') throw new Error('缺少本地端口');
		const send = (body: string) =>
			fetch(`http://127.0.0.1:${socket.port}${c.routes.commentSubmit.path}`, {
				method: 'POST',
				headers: { Origin: readerOrigin, 'Content-Type': 'application/json' },
				body: JSON.stringify({ ...sample, body }),
			});
		await success(c.submissionReceivedSchema, send('来自连接'));
		await failure(send('仍是同一来源'), 429, 'rate_limited');
	} finally {
		await new Promise<void>((resolve, reject) =>
			server.close((error) => (error ? reject(error) : resolve())),
		);
	}
	const closed = await fixture({ readerOrigin: '' });
	await failure(submit(closed), 403, 'forbidden');
});

it('构建快照告诉前台投稿交到哪里、只收哪个前台来的，没有开放时是空的', async () => {
	const f = await fixture();
	await f.login();
	expect((await snapshot(f)).submissions).toEqual({ url: origin, readerOrigin });
	const closed = await fixture({ readerOrigin: '' });
	await closed.login();
	expect((await snapshot(closed)).submissions).toBeNull();
});

it('公开入口只接受指定 Origin 与 JSON，预检只允许 POST 和 Content-Type', async () => {
	const f = await fixture();
	const path = c.routes.commentSubmit.path;
	const preflight = (origin: string, method: string, headers: string) =>
		f.app.request(path, {
			method: 'OPTIONS',
			headers: {
				Origin: origin,
				'Access-Control-Request-Method': method,
				'Access-Control-Request-Headers': headers,
			},
		});
	const ok = await preflight(readerOrigin, 'POST', 'content-type');
	expect(ok.status).toBe(204);
	expect(ok.headers.get('Access-Control-Allow-Origin')).toBe(readerOrigin);
	expect(ok.headers.get('Access-Control-Allow-Headers')).toBe('Content-Type');
	expect(ok.headers.get('Access-Control-Allow-Methods')).toBe('POST');
	expect(ok.headers.has('Access-Control-Allow-Credentials')).toBe(false);
	for (const origin of [null, 'null', 'https://other.example.com']) {
		const denied = await submit(f, {}, { origin });
		expect(denied.headers.has('Access-Control-Allow-Origin')).toBe(false);
		await failure(denied, 403, 'forbidden');
	}
	for (const args of [
		['https://other.example.com', 'POST', 'Content-Type'],
		[readerOrigin, 'PUT', 'Content-Type'],
		[readerOrigin, 'POST', 'authorization'],
	] as const)
		await failure(preflight(args[0], args[1], args[2]), 403, 'forbidden');
	const rawPost = (type: string, body: string | Uint8Array<ArrayBuffer>) =>
		f.app.request(
			path,
			{
				method: 'POST',
				headers: { Origin: readerOrigin, 'Content-Type': type },
				body,
			},
			{ incoming: { socket: { remoteAddress: '192.0.2.1' } } },
		);
	for (const [type, body, code] of [
		['text/plain', JSON.stringify(sample), 'invalid_input'],
		...[
			'; charset=latin1',
			'; extra',
			';',
			'; charset =utf-8',
			'; charset=utf-8; charset=utf-8',
			'; charset=utf-8, text/plain',
			'; charset="utf-8',
		].map(
			(params) => [`application/json${params}`, JSON.stringify(sample), 'invalid_input'] as const,
		),
		[
			'application/json',
			new Uint8Array(
				Buffer.concat([
					Buffer.from('{"postId":null,"nickname":"R","body":"'),
					Buffer.from([0xff]),
					Buffer.from('"}'),
				]),
			),
			'invalid_input',
		],
		['application/json', '{', 'invalid_input'],
		[
			'application/json',
			JSON.stringify({ ...sample, body: '字'.repeat(12000) }),
			'payload_too_large',
		],
	] as const) {
		const res = await rawPost(type, body);
		expect(res.headers.get('Access-Control-Allow-Origin')).toBe(readerOrigin);
		await failure(res, code === 'payload_too_large' ? 413 : 400, code);
	}
	await failure(submit(f, {}, { data: { ...sample, isOwner: true } }), 400, 'invalid_input');
	await failure(submit(f, {}, { data: { ...sample, honeypot: '' } }), 400, 'invalid_input');
	await failure(
		submit(f, {}, { data: { ...sample, subject: '填了', email: '未知字段' } }),
		400,
		'invalid_input',
	);
	await failure(submit(f, {}, { query: '?extra=1' }), 400, 'invalid_input');
	const secret = await submit(f, {}, { data: { subject: ' ', body: 1 } });
	expect(secret.status).toBe(200);
	expect(await secret.json()).toEqual(receipt);
	expect(
		await success(
			c.submissionReceivedSchema,
			submit(f, {}, { data: { ...sample, subject: '主题' } }),
		),
	).toEqual(receipt);
	expect(f.db.prepare('SELECT count(*) AS n FROM submission_receipts').get()?.n).toBe(0);
	expect(f.db.prepare('SELECT count(*) AS n FROM comments').get()?.n).toBe(0);
	const res = await rawPost('Application/JSON; charset=UTF-8', JSON.stringify(sample));
	expect(res.status).toBe(200);
	expect(res.headers.get('Access-Control-Allow-Origin')).toBe(readerOrigin);
	expect(await res.json()).toEqual(receipt);
	await f.login();
	expect((await list(f)).total).toBe(1);
	expect((await snapshot(f)).guestbookComments).toEqual([]);
	await success(
		c.submissionReceivedSchema,
		rawPost('application/json; charset="UTF-8"', JSON.stringify(sample)),
	);
});

it('文章和留言板分别检查开关，只接受同处已批准的上级，回复合并到顶层', async () => {
	const f = await fixture({ commentLimit10m: 20 });
	await f.login();
	const post = await success(c.postSchema, f.request('postCreate', { data: draft }), 201);
	const params = { id: post.id };
	await failure(submit(f, { postId: 'missing' }), 404, 'not_found');
	await failure(submit(f, { postId: post.id }), 404, 'not_found');
	await success(c.postSchema, f.request('postPublish', { data: { expectedVersion: 1 }, params }));
	await success(c.submissionReceivedSchema, submit(f, { postId: post.id }));
	const id = await newest(f);
	await failure(submit(f, { postId: post.id, parentId: id }), 400, 'invalid_input');
	await failure(submit(f, { postId: post.id, parentId: 'missing' }), 404, 'not_found');
	expect((await status(f, id, 'approved')).status).toBe(204);
	await failure(submit(f, { parentId: id }), 400, 'invalid_input');
	await success(c.submissionReceivedSchema, submit(f, { postId: post.id, parentId: id }));
	const child = await newest(f);
	expect((await status(f, child, 'approved')).status).toBe(204);
	await success(
		c.submissionReceivedSchema,
		submit(f, { postId: post.id, parentId: child, body: '孙回复' }),
	);
	expect((await list(f, `?status=pending&postId=${post.id}`)).items).toMatchObject([
		{ parentId: id },
	]);
	expect((await list(f, '?guestbook=true')).total).toBe(0);
	expect((await status(f, id, 'spam')).status).toBe(204);
	await failure(submit(f, { postId: post.id, parentId: child }), 400, 'invalid_input');
	expect((await snapshot(f)).posts[0]?.comments).toEqual([]);
	expect((await status(f, id, 'approved')).status).toBe(204);
	const site = await success(c.siteSettingsSchema, f.request('siteSettingsGet'));
	await success(
		c.siteSettingsSchema,
		f.request('siteSettingsUpdate', { data: { ...site, guestbookEnabled: false } }),
	);
	await failure(submit(f), 403, 'forbidden');
	await success(c.submissionReceivedSchema, submit(f, { postId: post.id, body: '独立开放' }));
	await success(
		c.siteSettingsSchema,
		f.request('siteSettingsUpdate', { data: { ...site, commentsEnabled: false } }),
	);
	await failure(submit(f, { postId: post.id }), 403, 'forbidden');
	await success(c.siteSettingsSchema, f.request('siteSettingsUpdate', { data: site }));
	await success(
		c.postSchema,
		f.request('postUpdate', { params, data: { expectedVersion: 2, commentsEnabled: false } }),
	);
	await failure(submit(f, { postId: post.id }), 403, 'forbidden');
	await success(c.submissionReceivedSchema, submit(f));
	expect((await snapshot(f)).posts[0]?.comments.map((v) => v.id)).toEqual([id, child]);
	expect((await f.request('postDelete', { params })).status).toBe(204);
	await failure(submit(f, { postId: post.id }), 404, 'not_found');
	expect((await snapshot(f)).posts).toEqual([]);
	expect((await f.request('trashPostPurge', { params })).status).toBe(204);
	expect((await list(f, `?postId=${post.id}`)).total).toBe(0);
});

it('待审已满仍可撤回批准，超限后拒绝新投稿', async () => {
	const f = await fixture({ commentPendingLimit: 1 });
	await f.login();
	await success(c.submissionReceivedSchema, submit(f));
	const id = await newest(f);
	expect((await status(f, id, 'approved')).status).toBe(204);
	await success(c.submissionReceivedSchema, submit(f, { body: '占满待审名额' }));
	expect((await status(f, id, 'pending')).status).toBe(204);
	expect((await success(c.statsResponseSchema, f.request('stats'))).pendingComments).toBe(2);
	await failure(submit(f, { body: '新投稿' }), 429, 'rate_limited');
});

it('每日维护只清理已满一天的收据', async () => {
	const f = await fixture();
	const receipts = () =>
		f.db.prepare('SELECT received_at FROM submission_receipts ORDER BY received_at').all();
	const start = f.deps.now().getTime();
	await success(c.submissionReceivedSchema, submit(f));
	await f.advance(1);
	await success(c.submissionReceivedSchema, submit(f, { body: '晚一毫秒' }));
	await f.advance(86_400_000 - 2);
	expect(receipts()).toEqual([{ received_at: start }, { received_at: start + 1 }]);
	await f.advance(1);
	expect(receipts()).toEqual([{ received_at: start + 1 }]);
});

it('滚动十分钟、一天与新投稿待审上限；重复、删除、重启不重置额度', async () => {
	const f = await fixture({ commentLimitDay: 4, commentPendingLimit: 3 });
	await f.login();
	for (const body of ['一', '二', '三'])
		await success(c.submissionReceivedSchema, submit(f, { body }));
	await success(c.submissionReceivedSchema, submit(f, { body: ' 三 ' }));
	expect((await success(c.statsResponseSchema, f.request('stats'))).pendingComments).toBe(3);
	expect(
		(await failure(submit(f, { body: '四' }, { peer: '192.0.2.4' }), 429, 'rate_limited')).message,
	).toContain('待审核');
	const id = await newest(f);
	expect(await counts(f.request('commentDelete', { params: { id } }))).toEqual({ count: 1 });
	await f.restart();
	await failure(submit(f, { body: '四' }, { forwarded: '192.0.2.9' }), 429, 'rate_limited');
	f.tick(599999);
	await failure(submit(f, { body: '四' }), 429, 'rate_limited');
	f.tick(1);
	await success(c.submissionReceivedSchema, submit(f, { body: '三' }));
	expect((await status(f, await newest(f), 'spam')).status).toBe(204);
	f.tick(86400000 - 600000 - 1);
	await failure(submit(f, { body: '四' }), 429, 'rate_limited');
	f.tick(1);
	await success(c.submissionReceivedSchema, submit(f, { body: '四' }));
});

it.each([commentHashKey, '0a'.repeat(32)])(
	'可信代理规范化后按配置密钥散列，同来源只处理待审留言 %#',
	async (key) => {
		const f = await fixture({ trustedProxyHops: 2, commentLimit10m: 1, commentHashKey: key });
		await f.login();
		for (const forwarded of ['192.0.2.8', 'invalid, 192.0.2.8'])
			await failure(submit(f, {}, { forwarded }), 400, 'invalid_input');
		const options = { forwarded: '192.0.2.9, ::ffff:c000:208, 192.0.2.2' };
		await success(c.submissionReceivedSchema, submit(f, {}, options));
		const id = await newest(f);
		const hash = createHmac('sha256', Buffer.from(key, 'hex'))
			.update('source\0' + '192.0.2.8')
			.digest('hex');
		expect(f.db.prepare('SELECT source_hash FROM comments WHERE id=?').get(id)?.source_hash).toBe(
			hash,
		);
		await failure(
			submit(f, { body: '第二条' }, { forwarded: '192.0.2.8, 192.0.2.2' }),
			429,
			'rate_limited',
		);
		const other = { forwarded: '192.0.2.7, 192.0.2.2' };
		await success(c.submissionReceivedSchema, submit(f, {}, other));
		expect((await status(f, id, 'approved')).status).toBe(204);
		const source = (id: string) =>
			f.db.prepare('SELECT source_hash FROM comments WHERE id=?').get(id)?.source_hash;
		expect(source(id)).toBeNull();
		await failure(f.request('commentSourceSpam', { params: { id } }), 400, 'invalid_input');
		const root = (await snapshot(f)).guestbookComments[0];
		expect(root).toEqual({
			id,
			postId: null,
			parentId: null,
			nickname: '读者',
			website: null,
			isOwner: false,
			body: '留言',
			createdAt: f.deps.now().toISOString(),
		});
		expect((await list(f)).items.find((v) => v.id === id)).toEqual({
			...root,
			status: 'approved',
			postTitle: null,
			postStatus: null,
			canSpamSource: false,
			parentNickname: null,
			floor: 1,
		});
		expect(JSON.stringify(await list(f))).not.toContain(hash);
		f.tick(600000);
		await success(c.submissionReceivedSchema, submit(f, { body: '第二条' }, options));
		const second = await newest(f);
		f.tick(600000);
		await success(c.submissionReceivedSchema, submit(f, { body: '第三条' }, options));
		const third = await newest(f);
		expect(await counts(f.request('commentSourceSpam', { params: { id: second } }))).toEqual({
			count: 2,
		});
		expect((await list(f, '?status=spam')).total).toBe(2);
		expect((await list(f, '?status=pending')).total).toBe(1);
		expect((await snapshot(f)).guestbookComments).toEqual([root]);
		expect(source(second)).toBeNull();
		expect(source(third)).toBeNull();
		expect((await status(f, second, 'pending')).status).toBe(204);
		expect(source(second)).toBeNull();
		expect(f.db.prepare('SELECT count(*) AS n FROM submission_receipts').get()?.n).toBe(4);
	},
);

it.each(['approved', 'spam'] as const)('从 %s 退回待审不会重获同来源拒绝能力', async (reviewed) => {
	const f = await fixture();
	await f.login();
	await success(c.submissionReceivedSchema, submit(f));
	const id = await newest(f);
	const item = async () => (await list(f)).items[0];
	expect(await item()).toMatchObject({ postStatus: null, canSpamSource: true });
	await status(f, id, reviewed);
	expect((await item())?.canSpamSource).toBe(false);
	await status(f, id, 'pending');
	expect(await item()).toMatchObject({ status: 'pending', canSpamSource: false });
	expect(
		f.db.prepare('SELECT source_hash FROM comments WHERE id=?').get(id)?.source_hash,
	).toBeNull();
	await failure(f.request('commentSourceSpam', { params: { id } }), 400, 'invalid_input');
});

it('管理列表区分已发布、撤回与回收站，顶层撤回批准时已批准回复也失去楼层', async () => {
	const f = await fixture();
	await f.login();
	const { id } = await success(c.postSchema, f.request('postCreate', { data: draft }), 201);
	const params = { id };
	await success(c.postSchema, f.request('postPublish', { params, data: { expectedVersion: 1 } }));
	const { root, child } = await thread(f, id);
	await status(f, child, 'approved');
	const reply = async () =>
		(await list(f, '?status=approved')).items.find((item) => item.id === child);
	expect(await reply()).toMatchObject({ postStatus: 'published', floor: 1 });
	await status(f, root, 'pending');
	expect(await reply()).toMatchObject({ postStatus: 'published', floor: null });
	await status(f, root, 'approved');
	await success(c.postSchema, f.request('postUnpublish', { params }));
	expect(await reply()).toMatchObject({ postStatus: 'draft', floor: null });
	expect((await f.request('postDelete', { params })).status).toBe(204);
	expect(await reply()).toMatchObject({ postStatus: 'trashed', floor: null });
});

it('单删回复后管理列表与公开快照仍保留父留言和兄弟回复', async () => {
	const f = await fixture();
	await f.login();
	const { root, child } = await thread(f, null);
	expect((await status(f, child, 'approved')).status).toBe(204);
	await success(c.submissionReceivedSchema, submit(f, { parentId: root, body: '兄弟回复' }));
	const sibling = await newest(f);
	expect((await status(f, sibling, 'approved')).status).toBe(204);
	expect((await snapshot(f)).guestbookComments.map((item) => item.id)).toEqual([
		root,
		child,
		sibling,
	]);
	expect(await counts(f.request('commentDelete', { params: { id: child } }))).toEqual({ count: 1 });
	const parent = { id: root, parentId: null };
	const reply = { id: sibling, parentId: root };
	expect(await list(f)).toMatchObject({ total: 2, items: [reply, parent] });
	expect((await snapshot(f)).guestbookComments).toMatchObject([parent, reply]);
});

it('批量批准只计实际改变的留言，重复批准计零条', async () => {
	const f = await fixture();
	await f.login();
	const { root, child } = await thread(f, null);
	const approve = () =>
		counts(f.request('commentBatchStatus', { data: { status: 'approved', ids: [root, child] } }));
	expect(await approve()).toEqual({ count: 1 });
	expect(await approve()).toEqual({ count: 0 });
});

async function withDeployHook() {
	const hook = vi.fn(async () => new Response());
	const f = await fixture({ hookOrigins: ['https://example.com'] }, { fetch: hook });
	await f.login();
	await success(
		c.deploySettingsSchema,
		f.request('deploySettingsUpdate', {
			data: { autoDeploy: true, hookUrl: 'https://example.com/hook' },
		}),
	);
	return { f, hook };
}

it('父留言公开时批准、撤回子回复各触发一次部署', async () => {
	const { f, hook } = await withDeployHook();
	const { child } = await thread(f, null);
	await f.advance(1000);
	expect(hook).toHaveBeenCalledTimes(1);
	expect((await status(f, child, 'approved')).status).toBe(204);
	await f.advance(1000);
	expect(hook).toHaveBeenCalledTimes(2);
	expect((await status(f, child, 'pending')).status).toBe(204);
	await f.advance(1000);
	expect(hook).toHaveBeenCalledTimes(3);
});

it('审核按权限，批量原子提交，已批准的变更在一秒内合并部署', async () => {
	const { f, hook } = await withDeployHook();
	const read = `Bearer ${(await f.token(['comments:read'])).token}`;
	const write = `Bearer ${(await f.token(['comments:write'])).token}`;
	for (const name of [
		'commentList',
		'commentStatus',
		'commentDelete',
		'commentReply',
		'commentSourceSpam',
		'commentBatchStatus',
		'commentBatchDelete',
	] as const) {
		const reading = name === 'commentList';
		await failure(f.request(name, { params: { id: 'id' }, auth: '' }), 401, 'unauthenticated');
		await failure(
			f.request(name, {
				params: { id: 'id' },
				auth: reading ? write : read,
			}),
			403,
			'forbidden',
		);
	}
	await success(c.submissionReceivedSchema, submit(f));
	const id = await newest(f);
	await success(c.submissionReceivedSchema, submit(f, { body: '另一条' }));
	const second = await newest(f);
	await failure(
		f.request('commentBatchStatus', {
			auth: write,
			data: { status: 'approved', ids: [id, 'missing'] },
		}),
		404,
		'not_found',
	);
	expect((await list(f, '?status=approved')).total).toBe(0);
	await f.advance(1000);
	expect(hook).toHaveBeenCalledTimes(0);
	expect(
		await counts(
			f.request('commentBatchStatus', {
				auth: write,
				data: { status: 'approved', ids: [id, second, id] },
			}),
		),
	).toEqual({ count: 2 });
	await f.advance(1000);
	expect(hook).toHaveBeenCalledTimes(1);
	const reply = await success(
		c.adminCommentSchema,
		f.request('commentReply', { params: { id }, auth: write, data: { body: '答复' } }),
		201,
	);
	expect(reply).toMatchObject({ parentId: id, isOwner: true, status: 'approved' });
	await success(
		c.adminCommentSchema,
		f.request('commentReply', { params: { id }, auth: write, data: { body: '未勾选的回复' } }),
		201,
	);
	await failure(f.request('commentSourceSpam', { params: { id: reply.id } }), 400, 'invalid_input');
	await f.advance(1000);
	expect(hook).toHaveBeenCalledTimes(2);
	await failure(f.request('commentDelete', { auth: write, params: { id } }), 403, 'forbidden');
	await failure(
		f.request('commentBatchDelete', { auth: write, data: { ids: [id] } }),
		403,
		'forbidden',
	);
	await failure(
		f.request('commentBatchDelete', { data: { ids: [id, 'missing'] } }),
		404,
		'not_found',
	);
	expect((await snapshot(f)).guestbookComments).toHaveLength(4);
	expect(
		await counts(f.request('commentBatchDelete', { data: { ids: [reply.id, id, second, id] } })),
	).toEqual({ count: 4 });
	await f.advance(1000);
	expect(hook).toHaveBeenCalledTimes(3);
	expect((await snapshot(f)).guestbookComments).toEqual([]);
	await success(c.submissionReceivedSchema, submit(f, { body: '单条审核' }));
	const single = await newest(f);
	expect((await status(f, single, 'approved')).status).toBe(204);
	await f.advance(1000);
	expect(hook).toHaveBeenCalledTimes(4);
	expect((await status(f, single, 'approved')).status).toBe(204);
	await f.advance(1000);
	expect(hook).toHaveBeenCalledTimes(4);
	expect(await counts(f.request('commentDelete', { params: { id: single } }))).toEqual({
		count: 1,
	});
	await f.advance(1000);
	expect(hook).toHaveBeenCalledTimes(5);
});

it('隐藏顶层与隐藏文章内的审核、级联删除均不增加部署序号', async () => {
	const f = await fixture({ commentLimit10m: 10 });
	await f.login();
	const generation = () => f.db.prepare('SELECT published FROM deploy_progress').get()?.published;
	const guestbook = await thread(f, null);
	expect((await status(f, guestbook.root, 'spam')).status).toBe(204);
	const post = await success(c.postSchema, f.request('postCreate', { data: draft }), 201);
	const params = { id: post.id };
	await success(c.postSchema, f.request('postPublish', { data: { expectedVersion: 1 }, params }));
	const article = await thread(f, post.id);
	await success(c.postSchema, f.request('postUnpublish', { params }));
	let before = generation();
	expect((await status(f, article.child, 'approved')).status).toBe(204);
	expect(generation()).toBe(before);
	expect((await f.request('postDelete', { params })).status).toBe(204);
	before = generation();
	expect((await status(f, article.child, 'spam')).status).toBe(204);
	expect((await status(f, guestbook.child, 'approved')).status).toBe(204);
	expect((await snapshot(f)).guestbookComments).toEqual([]);
	for (const { root } of [article, guestbook]) {
		expect(await counts(f.request('commentDelete', { params: { id: root } }))).toEqual({
			count: 2,
		});
	}
	expect((await list(f)).total).toBe(0);
	expect((await snapshot(f)).guestbookComments).toEqual([]);
	expect(generation()).toBe(before);
});

it('留言列表跨页补齐文章、父昵称和完整公开楼层，同刻按接收顺序，隐藏后重排', async () => {
	const f = await fixture({ commentLimit10m: 10 });
	await f.login();
	const post = await success(c.postSchema, f.request('postCreate', { data: draft }), 201);
	await success(
		c.postSchema,
		f.request('postPublish', { params: { id: post.id }, data: { expectedVersion: 1 } }),
	);
	await thread(f, null);
	await success(c.submissionReceivedSchema, submit(f, { postId: post.id, body: '首楼' }));
	const first = await newest(f);
	await status(f, first, 'approved');
	const { root, child } = await thread(f, post.id);
	const page = await list(f, '?limit=1&status=pending');
	expect(page.posts).toEqual([{ id: post.id, title: post.title }]);
	expect(page.items).toMatchObject([
		{ id: child, postTitle: post.title, parentNickname: sample.nickname, floor: 2 },
	]);
	await status(f, first, 'spam');
	expect((await list(f, '?limit=1')).items[0]?.floor).toBe(1);
	await status(f, root, 'pending');
	expect((await list(f, '?limit=1')).items[0]?.floor).toBeNull();
});

it.each(['commentBatchStatus', 'commentBatchDelete'] as const)(
	'%s 第二条写入失败，首条、来源和操作记录一并回滚',
	async (route) => {
		const f = await fixture();
		await f.login();
		await success(c.submissionReceivedSchema, submit(f));
		const id = await newest(f);
		await success(c.submissionReceivedSchema, submit(f, { body: '另一条' }));
		const second = await newest(f);
		const state = () =>
			f.db
				.prepare('SELECT data,source_hash FROM comments UNION ALL SELECT data,NULL FROM activity')
				.all();
		const before = state();
		const operation = route === 'commentBatchDelete' ? 'DELETE' : 'UPDATE';
		f.db.exec(
			`CREATE TRIGGER fail_second BEFORE ${operation} ON comments WHEN OLD.rowid=2 BEGIN SELECT RAISE(ABORT,'中途失败'); END;`,
		);
		const data = { ids: [id, second], ...(route === 'commentBatchStatus' && { status: 'spam' }) };
		await failure(f.request(route, { data }), 500, 'internal');
		expect(state()).toEqual(before);
	},
);

it('未同步数按每条公开留言计算，批量删除含级联的公开回复，排除未审回复', async () => {
	const { f } = await withDeployHook();
	const pending = async () =>
		(await success(c.statsResponseSchema, f.request('stats'))).pendingChanges;
	const { root, child } = await thread(f, null);
	expect(await pending()).toBe(1);
	for (const state of ['approved', 'pending', 'approved'] as const) {
		expect((await status(f, child, state)).status).toBe(204);
		expect(await pending()).toBe(2);
	}
	await success(
		c.adminCommentSchema,
		f.request('commentReply', { params: { id: child }, data: { body: '答复' } }),
		201,
	);
	expect(await pending()).toBe(3);
	await f.advance(1000);
	expect(await pending()).toBe(0);
	await success(c.submissionReceivedSchema, submit(f, { parentId: root, body: '尚未公开' }));
	expect(await counts(f.request('commentBatchDelete', { data: { ids: [root, child] } }))).toEqual({
		count: 4,
	});
	expect(await pending()).toBe(3);
	await f.advance(1000);
	expect(await pending()).toBe(0);
});

it('同时审核顶层和回复时，未同步数不受请求中 ID 排序影响', async () => {
	const { f } = await withDeployHook();
	const { root, child } = await thread(f, null);
	expect((await status(f, child, 'approved')).status).toBe(204);
	await f.advance(1000);
	for (const [state, ids] of [
		['pending', [root, child]],
		['approved', [child, root]],
	] as const) {
		expect(await counts(f.request('commentBatchStatus', { data: { status: state, ids } }))).toEqual(
			{ count: 2 },
		);
		expect((await success(c.statsResponseSchema, f.request('stats'))).pendingChanges).toBe(2);
		await f.advance(1000);
	}
});
