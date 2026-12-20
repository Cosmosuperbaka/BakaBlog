import { z } from 'zod';

/**
 * 读者提交的文字：留言与友链申请共用。
 * stored 系列用于读出已存的记录，只核对形状；reader 系列用于新提交，另外拒绝会扰乱版面或看不见的写法。
 */
export function textLength(max: number) {
	return (value: string) => value.isWellFormed() && value.length > 0 && [...value].length <= max;
}

/** 不换行的一段短文字。 */
export function storedLine(max: number, label: string) {
	return z
		.string()
		.refine((v) => !/\p{Cc}/u.test(v), `${label}含控制字符`)
		.trim()
		.refine(textLength(max), `${label}需要 1 至 ${max} 个字符`);
}

export const storedUrl = z
	.string()
	.trim()
	.min(1)
	.refine((v) => v.isWellFormed() && [...v].length <= 200, '网址最多 200 个字符')
	.regex(/^https?:\/\//i)
	.pipe(z.url({ protocol: /^https?$/ }));

// 只检查可见性，保留有文字时的连接符、变体选择符及组合形式。
export function readerText<T extends z.ZodType<string>>(schema: T) {
	return schema
		.refine((v) => !/[\u202a-\u202e\u2066-\u2069]/u.test(v), '含方向控制符')
		.refine((v) => /[^\s\u2800\p{Cf}\p{Default_Ignorable_Code_Point}]/u.test(v), '需要可见内容')
		.refine((v) => !/\p{M}{7}/u.test(v), '组合附加符最多连续 6 个');
}

export const readerLine = (max: number, label: string) => readerText(storedLine(max, label));

export const readerUrl = z
	.string()
	.refine((v) => !/\p{Cc}/u.test(v), '网址含控制字符')
	.pipe(storedUrl)
	.pipe(
		z.string().refine((v) => {
			const url = new URL(v);
			return !url.username && !url.password;
		}, '网址不能带用户名或密码'),
	);

/**
 * 投稿外壳：字段都可选、不看取值，只拒绝未知字段，用来先认出蜜罐 subject。
 * 真实投稿随后再按完整的 schema 校验。
 */
export function submissionEnvelope(keys: readonly string[]) {
	return z.strictObject({
		...Object.fromEntries(keys.map((key) => [key, z.unknown().optional()])),
		subject: z.string().optional(),
	});
}

/** 不论是否落入蜜罐，公开提交都得到同一句回执。 */
export const submissionReceivedSchema = z.strictObject({
	message: z.literal('已收到，等待审核'),
});
