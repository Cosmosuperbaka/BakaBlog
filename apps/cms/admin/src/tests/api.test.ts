import { buildPath, errorCodeSchema, refusedImage, routes } from '@bakablog/contract';
import { expect, it, vi } from 'vitest';
import { ApiError, createClient, type Transport } from '../lib/api.ts';

it('路由、编码、筛选、权限和请求体都使用契约', async () => {
	const send = vi
		.fn<Transport>()
		.mockResolvedValueOnce(Response.json({ items: [], total: 0 }))
		.mockResolvedValueOnce(new Response(null, { status: 204 }))
		.mockResolvedValueOnce(Response.json({ authenticated: true }));
	const api = createClient({ fetch: send });
	await api.postList({ q: '  你好 & 1  ', category: '技术', tag: '日志', offset: 40 });
	const url = new URL(send.mock.calls[0]?.[0] ?? '', 'https://example.com');
	expect(url.pathname).toBe(buildPath('postList'));
	expect(Object.fromEntries(url.searchParams)).toEqual({
		q: '你好 & 1',
		category: '技术',
		tag: '日志',
		offset: '40',
		limit: '20',
	});
	await api.commentStatus('中/文', { status: 'approved' });
	expect(send).toHaveBeenNthCalledWith(
		2,
		buildPath('commentStatus', { id: '中/文' }),
		expect.objectContaining({
			credentials: 'same-origin',
			method: routes.commentStatus.method,
			body: JSON.stringify({ status: 'approved' }),
		}),
	);
	expect(await api.login({ password: '测试' })).toEqual({ authenticated: true });
});

it('表单提示指出缺少的内容、网址写法和当前字段的字数上限', async () => {
	const send = vi.fn<Transport>();
	const api = createClient({ fetch: send });
	const friend = { name: '  ', url: 'example.com', avatarUrl: null, description: '', sort: 0 };
	await expect(api.friendCreate(friend)).rejects.toMatchObject({
		fields: { name: '请填写名字', url: '网址要以 http:// 或 https:// 开头' },
	});
	await expect(
		api.friendCreate({ ...friend, name: '字'.repeat(41), url: '' }),
	).rejects.toMatchObject({
		fields: { name: '最多 40 个字', url: '请填写网址' },
	});
	await expect(
		api.postCreate({ title: '字'.repeat(121), body: '', category: '生活' }),
	).rejects.toMatchObject({
		fields: { title: '最多 120 个字' },
	});
	expect(send).not.toHaveBeenCalled();
});

it('本地拒绝嵌套错误、未知字段和互斥筛选，保留字段路径', async () => {
	const send = vi.fn<Transport>();
	const api = createClient({ fetch: send });
	const input = {
		title: '文章',
		body: '',
		category: '生活',
		cover: { mediaId: '', alt: '' },
		extra: 1,
	};
	await expect(api.postCreate(input)).rejects.toMatchObject({
		status: 0,
		code: 'invalid_input',
		fields: { 'cover.mediaId': '请选择图片', extra: '未知字段' },
	});
	await expect(api.commentList({ guestbook: 'true', postId: 'id' })).rejects.toMatchObject({
		fields: { $: expect.any(String) },
	});
	await expect(api.mediaList({ limit: 101 })).rejects.toBeInstanceOf(ApiError);
	expect(send).not.toHaveBeenCalled();
});

it.each(errorCodeSchema.options)('错误 %s 保留状态、错误码、消息和字段', async (code) => {
	const status = {
		unauthenticated: 401,
		forbidden: 403,
		not_found: 404,
		invalid_input: 400,
		conflict: 409,
		payload_too_large: 413,
		rate_limited: 429,
		upstream_failed: 502,
		internal: 500,
	}[code];
	const error = { code, message: '操作失败', fields: { 'cover.mediaId': '媒体不存在' } };
	const onExpired = vi.fn();
	const api = createClient({ fetch: async () => Response.json({ error }, { status }), onExpired });
	await expect(api.postGet('id')).rejects.toMatchObject({ status, ...error });
	await expect(api.login({ password: '测试' })).rejects.toMatchObject({ status, ...error });
	expect(onExpired).toHaveBeenCalledTimes(status === 401 ? 1 : 0);
});

it('拒绝缺字段、多字段、无效 JSON、错误页、意外空响应及错误的二进制类型', async () => {
	const send = vi.fn<Transport>();
	const api = createClient({ fetch: send });
	for (const response of [
		Response.json({}),
		Response.json({ authenticated: true, extra: 1 }),
		new Response('not JSON'),
		new Response('<html>', { status: 502 }),
		new Response(null, { status: 204 }),
		Response.json({ error: 4 }, { status: 400 }),
	]) {
		send.mockResolvedValueOnce(response);
		await expect(api.session()).rejects.toMatchObject({
			status: response.status,
			code: 'invalid_response',
		});
	}
	send.mockResolvedValueOnce(new Response('<html>', { status: 502 }));
	await expect(api.session()).rejects.toThrow('服务器出错了');
	send.mockResolvedValueOnce(new Response('<html>'));
	await expect(api.session()).rejects.toThrow('刷新后再试');
	send.mockResolvedValueOnce(Response.json({}));
	await expect(api.backupDownload()).rejects.toMatchObject({ code: 'invalid_response' });
	send.mockResolvedValueOnce(Response.json({}));
	await expect(api.postDelete('id')).rejects.toMatchObject({ code: 'invalid_response' });
});

it('上传使用单个 file 字段，区分网络错误和取消', async () => {
	const send = vi.fn<Transport>().mockRejectedValue(new TypeError('连接失败'));
	const api = createClient({ fetch: send });
	const file = new File(['abc'], '图.png', { type: 'image/png' });
	await expect(api.mediaUpload(file)).rejects.toMatchObject({ status: 0, code: 'network' });
	const init = send.mock.calls[0]?.[1];
	expect(init?.headers).toBeUndefined();
	if (!(init?.body instanceof FormData)) throw new Error('缺少上传表单');
	expect(Array.from(init.body.entries())).toEqual([['file', file]]);
	await expect(api.mediaUpload(file, { signal: AbortSignal.abort() })).rejects.toMatchObject({
		code: 'cancelled',
	});
	expect(send).toHaveBeenCalledTimes(1);
});

it('不收的格式当场说明，不发请求；认不出类型的 HEIC 照片看后缀', async () => {
	const send = vi.fn<Transport>();
	const api = createClient({ fetch: send });
	const { heic, other } = refusedImage;
	for (const [name, type, message] of [
		['IMG_1.HEIC', '', heic],
		['照片', 'image/heif', heic],
		['说明.pdf', 'application/pdf', other],
		['没有后缀', '', other],
	] as const)
		await expect(api.mediaUpload(new File(['x'], name, { type })), name).rejects.toMatchObject({
			code: 'invalid_input',
			message,
		});
	expect(send).not.toHaveBeenCalled();
});

it('浏览器上传使用契约路径，进度、取消和会话失效共用同一套错误处理', async ({ onTestFinished }) => {
	const expired = vi.fn();
	const progress = vi.fn();
	const api = createClient({ onExpired: expired });
	const file = new File(['abc'], '图.png', { type: 'image/png' });
	const controller = new AbortController();
	const requests: UploadRequest[] = [];
	class UploadRequest {
		open = vi.fn();
		send = vi.fn<(body: FormData) => void>();
		status = 401;
		responseText = JSON.stringify({ error: { code: 'unauthenticated', message: '请登录' } });
		upload = {
			onprogress: (_event: { lengthComputable: boolean; loaded: number; total: number }) => {},
		};
		constructor() {
			requests.push(this);
		}
		onload() {}
		onabort() {}
		onloadend() {}
		abort() {
			this.onabort();
			this.onloadend();
		}
	}
	vi.stubGlobal('XMLHttpRequest', UploadRequest);
	onTestFinished(() => {
		vi.unstubAllGlobals();
	});
	const first = api.mediaUpload(file, { progress, signal: controller.signal });
	const xhr = requests[0];
	if (!xhr) throw new Error('未发出上传请求');
	expect(xhr.open).toHaveBeenCalledExactlyOnceWith(
		routes.mediaUpload.method,
		buildPath('mediaUpload'),
	);
	expect(xhr.send.mock.calls[0]?.[0].get('file')).toBe(file);
	xhr.upload.onprogress({ lengthComputable: true, loaded: 2, total: 5 });
	expect(progress).toHaveBeenCalledExactlyOnceWith(0.4);
	controller.abort();
	await expect(first).rejects.toMatchObject({ code: 'cancelled' });
	const second = api.mediaUpload(file, { progress });
	requests[1]?.onload();
	requests[1]?.onloadend();
	await expect(second).rejects.toMatchObject({ status: 401, code: 'unauthenticated' });
	expect(expired).toHaveBeenCalledOnce();
});
