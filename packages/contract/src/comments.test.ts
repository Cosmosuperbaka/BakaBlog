import { expect, it } from 'vitest';
import {
	adminCommentSchema,
	commentReplySchema,
	commentSubmitSchema,
	publicCommentSchema,
} from './index.ts';

const input = { postId: null, nickname: '读者', body: '正文' };
it('规范化纯文本，按 Unicode 码点计算边界', () => {
	expect(
		commentSubmitSchema.parse({
			...input,
			nickname: '　昵称 ',
			body: ' \t甲\r\n\r\n \t\n\n乙\t丙 <b>**字**</b>\n',
		}),
	).toEqual({
		...input,
		nickname: '昵称',
		body: '甲\n\n乙\t丙 <b>**字**</b>',
	});
	for (const [field, max] of [
		['nickname', 24],
		['body', 2000],
	] as const) {
		for (const n of [1, max])
			expect(commentSubmitSchema.safeParse({ ...input, [field]: '🐉'.repeat(n) }).success).toBe(
				true,
			);
		for (const value of ['　', '🐉'.repeat(max + 1), '\u0000字', '字\u0085', '字\u007f', '\ud800'])
			expect(commentSubmitSchema.safeParse({ ...input, [field]: value }).success).toBe(false);
		for (const value of [
			' \u200b\u200d ',
			'\ufe0f',
			`a${'\u0301'.repeat(7)}`,
			...Array.from(
				[0x202a, 0x202b, 0x202c, 0x202d, 0x202e, 0x2066, 0x2067, 0x2068, 0x2069],
				(cp) => `字${String.fromCodePoint(cp)}`,
			),
		])
			expect(commentSubmitSchema.safeParse({ ...input, [field]: value }).success).toBe(false);
		for (const value of ['👩\u200d💻', 'نیم\u200cفاصله', `a${'\u0301'.repeat(6)}e\u0301`])
			expect(commentSubmitSchema.safeParse({ ...input, [field]: value })).toMatchObject({
				success: true,
				data: { [field]: value },
			});
	}
	for (const value of ['\t字', '名\n', '名\r'])
		expect(commentSubmitSchema.safeParse({ ...input, nickname: value }).success).toBe(false);
});
it('昵称、正文和站主回复拒绝纯盲文空格，保留盲文中的空格', () => {
	for (const blank of ['\u2800', '\u2800 \u2800']) {
		expect(commentSubmitSchema.safeParse({ ...input, nickname: blank }).success).toBe(false);
		expect(commentSubmitSchema.safeParse({ ...input, body: blank }).success).toBe(false);
		expect(commentReplySchema.safeParse({ body: blank }).success).toBe(false);
	}
	const text = '⠁\u2800⠃';
	const submission = { ...input, nickname: text, body: text };
	expect(commentSubmitSchema.parse(submission)).toEqual(submission);
	expect(commentReplySchema.parse({ body: text })).toEqual({ body: text });
});
it('网址限 HTTP(S) 与 200 字符，提交、公开及管理视图拒绝未知字段', () => {
	const url = 'https://example.com/'.padEnd(200, 'a');
	for (const website of [null, undefined, 'http://example.com', url])
		expect(commentSubmitSchema.safeParse({ ...input, website }).success).toBe(true);
	for (const website of [
		`${url}a`,
		'ftp://example.com',
		'javascript:void(0)',
		'//example.com',
		'不是网址',
		'https://name@example.com/',
		'https://:pwd@example.com/',
		'https://exa\nmple.com/',
		'\thttps://example.com/',
		'https://example.com/\u0085',
	])
		expect(commentSubmitSchema.safeParse({ ...input, website }).success).toBe(false);
	for (const key of ['email', 'status', 'isOwner', 'sourceHash'])
		expect(commentSubmitSchema.safeParse({ ...input, [key]: true }).success).toBe(false);
	const item = {
		...input,
		id: 'id',
		parentId: null,
		website: null,
		isOwner: false,
		createdAt: '2026-01-01T00:00:00Z',
	};
	expect(publicCommentSchema.safeParse({ ...item, status: 'pending' }).success).toBe(false);
	expect(
		adminCommentSchema.safeParse({ ...item, status: 'pending', sourceHash: '私有' }).success,
	).toBe(false);
});
