import { buildPath, type CommentSubmit } from '@bakablog/contract';
import { expect, it, vi } from 'vitest';
import { submitComment } from './submit.ts';

const endpoint = `https://example.com${buildPath('commentSubmit')}`;
const form: CommentSubmit = { postId: null, nickname: ' 庭前 ', body: ' 你好！ ', website: '' };

it('按契约清洗字段，公开提交只发 JSON，不带凭据', async () => {
	const request = vi.fn<typeof fetch>(async () => Response.json({ message: '已收到，等待审核' }));
	expect(await submitComment(endpoint, form, request)).toEqual({ status: 'success' });
	expect(request).toHaveBeenCalledTimes(1);
	const [url, options] = request.mock.calls[0] ?? [];
	expect(url).toBe(endpoint);
	expect(options).toMatchObject({
		method: 'POST',
		credentials: 'omit',
		headers: { 'Content-Type': 'application/json' },
	});
	expect(JSON.parse(String(options?.body))).toEqual({
		postId: null,
		nickname: '庭前',
		body: '你好！',
		website: null,
	});
});

it('未配置或本地无效时不发请求，返回可定位字段', async () => {
	const request = vi.fn<typeof fetch>();
	expect(await submitComment(null, form, request)).toEqual({ status: 'closed' });
	for (const field of ['nickname', 'body', 'website'] as const) {
		const input = { ...form, [field]: field === 'website' ? '无效地址' : ' ' };
		expect(await submitComment(endpoint, input, request)).toEqual({ status: 'invalid', field });
	}
	expect(request).not.toHaveBeenCalled();
});

it.each([
	[429, 'rate-limited'],
	[403, 'closed'],
	[404, 'closed'],
	[503, 'network'],
] as const)('处理 HTTP %i', async (status, result) => {
	expect(await submitComment(endpoint, form, async () => new Response(null, { status }))).toEqual({
		status: result,
	});
});

it('服务端校验和已不存在的回复目标精确定位到字段', async () => {
	const invalid = Response.json(
		{ error: { code: 'invalid_input', message: '无效', fields: { nickname: '无效' } } },
		{ status: 400 },
	);
	expect(await submitComment(endpoint, form, async () => invalid)).toEqual({
		status: 'invalid',
		field: 'nickname',
	});
	expect(
		await submitComment(
			endpoint,
			{ ...form, parentId: 'missing' },
			async () => new Response(null, { status: 404 }),
		),
	).toEqual({ status: 'invalid', field: 'parentId' });
});

it('断网或意外的成功响应不能当作投稿成功', async () => {
	expect(
		await submitComment(endpoint, form, async () => {
			throw new TypeError('网络断开');
		}),
	).toEqual({ status: 'network' });
	expect(await submitComment(endpoint, form, async () => Response.json({}))).toEqual({
		status: 'network',
	});
});
