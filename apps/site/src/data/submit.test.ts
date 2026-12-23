import { buildPath } from '@bakablog/contract';
import { expect, it, vi } from 'vitest';
import { submit } from './submit.ts';

const endpoint = `https://example.com${buildPath('commentSubmit')}`;
const comment = { postId: null, nickname: ' 庭前 ', body: ' 你好！ ', website: null };
const friend = {
	name: ' 南风 ',
	url: 'https://example.com/wind',
	avatarUrl: null,
	description: '拍船。',
	email: null,
};
const received = () => Response.json({ message: '已收到，等待审核' });

it.each([
	['comment', comment, { ...comment, nickname: '庭前', body: '你好！' }],
	['friend', friend, { ...friend, name: '南风' }],
] as const)('%s 按契约清洗字段，只发 JSON，不带凭据', async (kind, input, sent) => {
	const request = vi.fn<typeof fetch>(async () => received());
	expect(await submit(kind, endpoint, input, request)).toEqual({ status: 'success' });
	expect(request).toHaveBeenCalledTimes(1);
	const [url, options] = request.mock.calls[0] ?? [];
	expect(url).toBe(endpoint);
	expect(options).toMatchObject({
		method: 'POST',
		credentials: 'omit',
		headers: { 'Content-Type': 'application/json' },
	});
	expect(JSON.parse(String(options?.body))).toEqual(sent);
});

it('没有地址或本地就不合格时不发请求，并指出是哪一栏', async () => {
	const request = vi.fn<typeof fetch>();
	expect(await submit('comment', null, comment, request)).toEqual({ status: 'closed' });
	for (const [kind, input, ...fields] of [
		['comment', { ...comment, nickname: ' ' }, 'nickname'],
		['comment', { ...comment, website: '无效地址' }, 'website'],
		['comment', { ...comment, body: '', nickname: '' }, 'nickname', 'body'],
		['friend', { ...friend, url: 'example.com' }, 'url'],
		['friend', { ...friend, description: '', email: '不是邮箱' }, 'description', 'email'],
	] as const)
		expect(await submit(kind, endpoint, input, request)).toEqual({ status: 'invalid', fields });
	expect(request).not.toHaveBeenCalled();
});

it.each([
	[429, 'rate-limited'],
	[403, 'closed'],
	[404, 'closed'],
	[413, 'too-large'],
	[500, 'server'],
	[503, 'server'],
] as const)('处理 HTTP %i', async (status, result) => {
	const request = async () => new Response(null, { status });
	expect(await submit('friend', endpoint, friend, request)).toEqual({ status: result });
});

it('服务端指出的字段与已不存在的回复目标都能定位，未知字段不透传', async () => {
	const refuse = (field: string) => async () =>
		Response.json(
			{ error: { code: 'invalid_input', message: '无效', fields: { [field]: '无效' } } },
			{ status: 400 },
		);
	expect(await submit('comment', endpoint, comment, refuse('nickname'))).toEqual({
		status: 'invalid',
		fields: ['nickname'],
	});
	expect(await submit('comment', endpoint, comment, refuse('别的'))).toEqual({
		status: 'invalid',
		fields: [],
	});
	const gone = async () => new Response(null, { status: 404 });
	expect(await submit('comment', endpoint, { ...comment, parentId: 'missing' }, gone)).toEqual({
		status: 'invalid',
		fields: ['parentId'],
	});
});

it('断网或意外的成功响应不能当作提交成功', async () => {
	const offline = async () => {
		throw new TypeError('网络断开');
	};
	expect(await submit('comment', endpoint, comment, offline)).toEqual({ status: 'network' });
	expect(await submit('comment', endpoint, comment, async () => Response.json({}))).toEqual({
		status: 'network',
	});
});
