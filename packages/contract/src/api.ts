import { z } from 'zod';
import {
	apiTokenSchema,
	channelSchema,
	deployRecordSchema,
	friendSchema,
	mediaSchema,
	noteSchema,
	pageSchema,
	postRevisionSchema,
	postSchema,
	postSummarySchema,
	publishStatusSchema,
	siteSettingsSchema,
	tagSchema,
	timestampSchema,
} from './entities.ts';

/** 所有非 2xx 响应的统一形状。 */
export const errorCodeSchema = z.enum([
	'unauthenticated',
	'forbidden',
	'not_found',
	'invalid_input',
	'conflict',
	'payload_too_large',
	'rate_limited',
	'upstream_failed',
	'internal',
]);
export type ErrorCode = z.infer<typeof errorCodeSchema>;

export const errorResponseSchema = z.strictObject({
	error: z.strictObject({
		code: errorCodeSchema,
		message: z.string(),
		/** invalid_input 时逐字段给出问题，键是字段路径。 */
		fields: z.record(z.string(), z.string()).optional(),
	}),
});
export type ErrorResponse = z.infer<typeof errorResponseSchema>;

const pagingQuery = {
	limit: z.coerce.number().int().min(1).max(100).default(20),
	offset: z.coerce.number().int().min(0).default(0),
};

export function listResponseSchema<T extends z.ZodType>(item: T) {
	return z.strictObject({ items: z.array(item), total: z.number().int().min(0) });
}

export const postListQuerySchema = z.strictObject({
	...pagingQuery,
	channel: channelSchema.optional(),
	status: publishStatusSchema.optional(),
	tag: tagSchema.optional(),
	/** 在标题、摘要与正文里做子串匹配。 */
	q: z.string().trim().max(80).optional(),
});
export type PostListQuery = z.infer<typeof postListQuerySchema>;
export const postListResponseSchema = listResponseSchema(postSummarySchema);

export const noteListQuerySchema = z.strictObject({
	...pagingQuery,
	status: publishStatusSchema.optional(),
});
export const noteListResponseSchema = listResponseSchema(noteSchema);

export const mediaListQuerySchema = z.strictObject(pagingQuery);
export const mediaListResponseSchema = listResponseSchema(mediaSchema);

export const tagCountSchema = z.strictObject({ tag: tagSchema, count: z.number().int().min(1) });
export const tagListResponseSchema = z.strictObject({ items: z.array(tagCountSchema) });

export const loginRequestSchema = z.strictObject({ password: z.string().min(1).max(200) });
export const sessionResponseSchema = z.strictObject({ authenticated: z.boolean() });

/** 明文令牌只在创建的这一次响应里出现。 */
export const apiTokenCreatedSchema = z.strictObject({
	token: z.string(),
	record: apiTokenSchema,
});

export const statsResponseSchema = z.strictObject({
	posts: z.strictObject({ draft: z.number().int(), published: z.number().int() }),
	notes: z.strictObject({ draft: z.number().int(), published: z.number().int() }),
	media: z.number().int(),
	/** 最近一次内容变更晚于最近一次成功部署时为真，即前台还没同步。 */
	pendingDeploy: z.boolean(),
	lastDeploy: deployRecordSchema.nullable(),
});
export type StatsResponse = z.infer<typeof statsResponseSchema>;

/**
 * 前台构建用的内容快照：只含已发布的内容，以及它们引用到的媒体。
 * 文章按发布时间倒序。
 */
export const exportSnapshotSchema = z.strictObject({
	generatedAt: timestampSchema,
	site: siteSettingsSchema,
	posts: z.array(postSchema),
	notes: z.array(noteSchema),
	friends: z.array(friendSchema),
	pages: z.array(pageSchema),
	media: z.array(mediaSchema),
});
export type ExportSnapshot = z.infer<typeof exportSnapshotSchema>;

/** 不分页的列表统一用 `{ items }`。 */
export function itemsResponseSchema<T extends z.ZodType>(item: T) {
	return z.strictObject({ items: z.array(item) });
}
export const postRevisionListResponseSchema = itemsResponseSchema(postRevisionSchema);
export const friendListResponseSchema = itemsResponseSchema(friendSchema);
export const apiTokenListResponseSchema = itemsResponseSchema(apiTokenSchema);
/** 部署记录按时间倒序，只保留最近的一批。 */
export const deployListResponseSchema = itemsResponseSchema(deployRecordSchema);
