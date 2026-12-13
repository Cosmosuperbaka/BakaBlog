import { z } from 'zod';
import { idSchema, postSchema, timestampSchema } from './entities.ts';

function textLength(max: number) {
	return (value: string) => value.isWellFormed() && value.length > 0 && [...value].length <= max;
}
const storedNickname = z
	.string()
	.refine((v) => !/\p{Cc}/u.test(v), '昵称含控制字符')
	.trim()
	.refine(textLength(24), '昵称需要 1 至 24 个字符');
const storedBody = z
	.string()
	.transform((v) => v.replaceAll('\r\n', '\n'))
	.refine((v) => !/\p{Cc}/u.test(v.replace(/[\n\t]/g, '')), '正文含控制字符')
	.transform((v) => v.trim().replace(/\n(?:[^\S\n]*\n)+/gu, '\n\n'))
	.refine(textLength(2000), '正文需要 1 至 2000 个字符');
const storedWebsite = z
	.string()
	.trim()
	.refine(textLength(200), '网址最多 200 个字符')
	.regex(/^https?:\/\//i)
	.pipe(z.url({ protocol: /^https?$/ }));

// 只检查可见性，保留有文字时的连接符、变体选择符及组合形式。
function readerText(schema: typeof storedBody | typeof storedNickname) {
	return schema
		.refine((v) => !/[\u202a-\u202e\u2066-\u2069]/u.test(v), '含方向控制符')
		.refine((v) => /[^\s\u2800\p{Cf}\p{Default_Ignorable_Code_Point}]/u.test(v), '需要可见内容')
		.refine((v) => !/\p{M}{7}/u.test(v), '组合附加符最多连续 6 个');
}
const nickname = readerText(storedNickname);
const body = readerText(storedBody);
const website = z
	.string()
	.refine((v) => !/\p{Cc}/u.test(v), '网址含控制字符')
	.pipe(storedWebsite)
	.pipe(
		z.string().refine((v) => {
			const url = new URL(v);
			return !url.username && !url.password;
		}, '网址不能带用户名或密码'),
	);

export const commentStatusSchema = z.enum(['pending', 'approved', 'spam']);
export type CommentStatus = z.infer<typeof commentStatusSchema>;
export const publicCommentSchema = z.strictObject({
	id: idSchema,
	/** 留言板用 null，文章用其稳定 ID。 */
	postId: idSchema.nullable(),
	parentId: idSchema.nullable(),
	// 历史记录仍可读取、审核及删除。新写入的文本由提交与站主回复契约检查。
	nickname: storedNickname,
	website: storedWebsite.nullable(),
	body: storedBody,
	isOwner: z.boolean(),
	createdAt: timestampSchema,
});
export type PublicComment = z.infer<typeof publicCommentSchema>;
export const adminCommentSchema = publicCommentSchema.extend({ status: commentStatusSchema });
export type AdminComment = z.infer<typeof adminCommentSchema>;
export const commentListItemSchema = adminCommentSchema.extend({
	postTitle: postSchema.shape.title.nullable(),
	/** 留言板为 null，回收站优先于文章的发布状态。 */
	postStatus: postSchema.shape.status.or(z.literal('trashed')).nullable(),
	/** 仅仍可按来源批审的待审留言为真。 */
	canSpamSource: z.boolean(),
	parentNickname: storedNickname.nullable(),
	/** 顶层尚未公开时没有楼层，回复沿用所在楼层。 */
	floor: z.number().int().positive().nullable(),
});
export type CommentListItem = z.infer<typeof commentListItemSchema>;

/** 同一处的公开留言按接收顺序传入，时间相同则保留该顺序。 */
export function floors<T extends Pick<PublicComment, 'id' | 'parentId' | 'createdAt'>>(
	comments: T[],
) {
	const ordered = comments.toSorted(
		(left, right) => Date.parse(left.createdAt) - Date.parse(right.createdAt),
	);
	const replies = Map.groupBy(ordered, (item) => item.parentId);
	return (replies.get(null) ?? []).map((item, index) => ({
		...item,
		floor: index + 1,
		replies: replies.get(item.id) ?? [],
	}));
}

export const commentSubmitSchema = z.strictObject({
	postId: idSchema.nullable(),
	parentId: idSchema.nullable().optional(),
	nickname,
	website: website.nullable().optional(),
	body,
	subject: z.literal('').optional(),
});
/** 先识别蜜罐，仍拒绝未知字段；真实投稿随后执行完整校验。 */
export const commentSubmissionEnvelopeSchema = z.strictObject({
	...Object.fromEntries(
		commentSubmitSchema.keyof().options.map((key) => [key, z.unknown().optional()]),
	),
	subject: z.string().optional(),
});
export type CommentSubmit = z.infer<typeof commentSubmitSchema>;
export const commentReceivedSchema = z.strictObject({ message: z.literal('已收到，等待审核') });
export const commentReplySchema = z.strictObject({ body });
export const commentStatusInputSchema = z.strictObject({ status: commentStatusSchema });
export const commentBatchSchema = z.strictObject({ ids: z.array(idSchema).min(1).max(100) });
export const commentBatchStatusSchema = commentBatchSchema.extend(commentStatusInputSchema.shape);
export const commentCountSchema = z.strictObject({ count: z.number().int().nonnegative() });
