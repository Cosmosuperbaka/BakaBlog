import { z } from 'zod';
import { idSchema, postSchema, timestampSchema } from './entities.ts';
import {
	readerLine,
	readerText,
	readerUrl,
	storedLine,
	storedUrl,
	submissionEnvelope,
	textLength,
} from './reader.ts';

const storedNickname = storedLine(24, '昵称');
const storedBody = z
	.string()
	.transform((v) => v.replaceAll('\r\n', '\n'))
	.refine((v) => !/\p{Cc}/u.test(v.replace(/[\n\t]/g, '')), '正文含控制字符')
	.transform((v) => v.trim().replace(/\n(?:[^\S\n]*\n)+/gu, '\n\n'))
	.refine(textLength(2000), '正文需要 1 至 2000 个字符');

const nickname = readerLine(24, '昵称');
const body = readerText(storedBody);

export const commentStatusSchema = z.enum(['pending', 'approved', 'spam']);
export type CommentStatus = z.infer<typeof commentStatusSchema>;
export const publicCommentSchema = z.strictObject({
	id: idSchema,
	/** 关于页的留言板用 null，文章用其稳定 ID。 */
	postId: idSchema.nullable(),
	parentId: idSchema.nullable(),
	// 历史记录仍可读取、审核及删除。新写入的文本由提交与站主回复契约检查。
	nickname: storedNickname,
	website: storedUrl.nullable(),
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
	website: readerUrl.nullable().optional(),
	body,
	subject: z.literal('').optional(),
});
export const commentSubmissionEnvelopeSchema = submissionEnvelope(
	commentSubmitSchema.keyof().options,
);
export type CommentSubmit = z.infer<typeof commentSubmitSchema>;
export const commentReplySchema = z.strictObject({ body });
export const commentStatusInputSchema = z.strictObject({ status: commentStatusSchema });
/** 删除与批量审核返回实际影响的条数：删除会连带回复，不能按选中项推算。 */
export const commentCountSchema = z.strictObject({ count: z.number().int().nonnegative() });
export const commentBatchSchema = z.strictObject({ ids: z.array(idSchema).min(1).max(100) });
export const commentBatchStatusSchema = commentBatchSchema.extend(commentStatusInputSchema.shape);
