import { z } from 'zod';
import { idSchema, timestampSchema } from './entities.ts';
import { readerLine, readerUrl, storedLine, storedUrl, submissionEnvelope } from './reader.ts';

const email = z.string().trim().max(254).pipe(z.email('邮箱格式不正确'));

/** 读者在友链页提交的申请。 */
export const friendApplySchema = z.strictObject({
	name: readerLine(40, '博客名称'),
	url: readerUrl,
	avatarUrl: readerUrl.nullable().optional(),
	description: readerLine(120, '简介'),
	/** 选填，只用来通知申请人结果，不进快照，通过后也不保留。 */
	email: email.nullable().optional(),
	/** 蜜罐：页面上藏起来的一栏，正常读者不会填。 */
	subject: z.literal('').optional(),
});
export type FriendApply = z.infer<typeof friendApplySchema>;
export const friendApplyEnvelopeSchema = submissionEnvelope(friendApplySchema.keyof().options);

/** 待审核的申请；通过或拒绝之后就删除。 */
export const friendApplicationSchema = z.strictObject({
	id: idSchema,
	name: storedLine(40, '博客名称'),
	url: storedUrl,
	avatarUrl: storedUrl.nullable(),
	description: storedLine(120, '简介'),
	email: email.nullable(),
	createdAt: timestampSchema,
});
export type FriendApplication = z.infer<typeof friendApplicationSchema>;
