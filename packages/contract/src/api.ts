import { z } from 'zod';
import { activityGroupSchema } from './activity.ts';
import { commentListItemSchema, commentStatusSchema, publicCommentSchema } from './comments.ts';
import {
	activitySchema,
	albumSchema,
	apiTokenSchema,
	channelSchema,
	contentVersionSchema,
	deployRecordSchema,
	friendSchema,
	idSchema,
	mediaSchema,
	mediaUsageSchema,
	noteSchema,
	pageSchema,
	postRevisionSummarySchema,
	postSchema,
	postStatusSchema,
	postSummarySchema,
	projectSchema,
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
		/** 内容写入前提不匹配时返回当前序号。 */
		version: contentVersionSchema.optional(),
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

/** 不分页的列表统一用 `{ items }`。 */
export function itemsResponseSchema<T extends z.ZodType>(item: T) {
	return z.strictObject({ items: z.array(item) });
}

export const commentListQuerySchema = z
	.strictObject({
		...pagingQuery,
		status: commentStatusSchema.optional(),
		postId: idSchema.optional(),
		guestbook: z.literal('true').optional(),
	})
	.refine((v) => !(v.postId && v.guestbook), '文章与留言板筛选互斥');
export type CommentListQuery = z.infer<typeof commentListQuerySchema>;
export const commentListResponseSchema = listResponseSchema(commentListItemSchema).extend({
	/** 登录会话用来按文章筛选，不受当前分页和状态影响。 */
	posts: z.array(postSchema.pick({ id: true, title: true })).optional(),
});

export const postListQuerySchema = z.strictObject({
	...pagingQuery,
	channel: channelSchema.optional(),
	status: postStatusSchema.optional(),
	tag: tagSchema.optional(),
	/** 在标题、摘要与正文里做子串匹配。 */
	q: z.string().trim().max(80).optional(),
});
export type PostListQuery = z.infer<typeof postListQuerySchema>;
/** 普通列表与回收站列表都用这个形状；回收站按移入时间倒序。 */
export const postListResponseSchema = listResponseSchema(postSummarySchema);

export const noteListQuerySchema = z.strictObject({
	...pagingQuery,
	status: publishStatusSchema.optional(),
});
export const noteListResponseSchema = listResponseSchema(noteSchema);

export const albumListQuerySchema = z.strictObject({
	...pagingQuery,
	status: publishStatusSchema.optional(),
});
export const albumListResponseSchema = listResponseSchema(albumSchema);

export const mediaListQuerySchema = z.strictObject({
	...pagingQuery,
	/** 在文件名里做子串匹配。 */
	q: z.string().trim().max(80).optional(),
	/** unused：只列没有被任何内容引用的媒体。 */
	usage: z.enum(['all', 'unused']).default('all'),
});
export const mediaListResponseSchema = listResponseSchema(mediaSchema);
export const mediaUsageResponseSchema = itemsResponseSchema(mediaUsageSchema);

export const tagCountSchema = z.strictObject({ tag: tagSchema, count: z.number().int().min(1) });
export const tagListResponseSchema = z.strictObject({ items: z.array(tagCountSchema) });

/** 把一个标签改名；目标标签已存在时等于合并。 */
export const tagRenameRequestSchema = z.strictObject({ from: tagSchema, to: tagSchema });
export const tagRenameResponseSchema = z.strictObject({
	/** 被改动的文章与作品总数。 */
	updated: z.number().int().min(0),
});

export const tagDeleteRequestSchema = z.strictObject({ tag: tagSchema });
export const tagDeleteResponseSchema = z.strictObject({ updated: z.number().int().nonnegative() });

export const loginRequestSchema = z.strictObject({ password: z.string().min(1).max(200) });
export const authResponseSchema = z.strictObject({ authenticated: z.boolean() });
export const sessionResponseSchema = authResponseSchema.extend({
	readerOrigin: z
		.url({ protocol: /^https?$/ })
		.refine((value) => URL.parse(value)?.origin === value)
		.nullable(),
});

/** 明文令牌只在创建的这一次响应里出现。 */
export const apiTokenCreatedSchema = z.strictObject({
	token: z.string(),
	record: apiTokenSchema,
});

const draftAndPublished = z.strictObject({
	draft: z.number().int().min(0),
	published: z.number().int().min(0),
});

export const statsResponseSchema = z.strictObject({
	posts: z.strictObject({
		draft: z.number().int().min(0),
		scheduled: z.number().int().min(0),
		published: z.number().int().min(0),
		trashed: z.number().int().min(0),
	}),
	notes: draftAndPublished,
	albums: draftAndPublished,
	projects: z.number().int().min(0),
	pages: z.number().int().min(0),
	media: z.number().int().min(0),
	/** 全部媒体文件的字节数。 */
	mediaBytes: z.number().int().min(0),
	/** 已发布文章的总字数，算法与发布前检查里的字数一致。 */
	words: z.number().int().min(0),
	/**
	 * 最近 371 天里每天发布的文章与短记数，按站点时区分日，只列有内容的日子，日期升序。
	 * 管理界面用它画写作日历。
	 */
	days: z.array(
		z.strictObject({
			date: z.iso.date(),
			posts: z.number().int().min(0),
			notes: z.number().int().min(0),
		}),
	),
	/** 最近一次内容变更晚于最近一次成功部署时为真，即前台还没同步。 */
	pendingDeploy: z.boolean(),
	lastDeploy: deployRecordSchema.nullable(),
});
export type StatsResponse = z.infer<typeof statsResponseSchema>;

export const activityQueryMaxLength = 80;
export const activityListQuerySchema = z.strictObject({
	...pagingQuery,
	group: activityGroupSchema.optional(),
	q: z.string().trim().max(activityQueryMaxLength).optional(),
});
/** 操作记录按时间倒序。 */
export const activityListResponseSchema = listResponseSchema(activitySchema);

/**
 * 给 Agent 的写作说明：站长自己写的约定，加上由系统给出的事实。
 * 管理界面的「写作约定」页编辑的是 conventions。
 */
export const writingGuideSchema = z.strictObject({
	/** 站长写的约定，Markdown；例如语气、标签的用法、哪些事要先问。 */
	conventions: z.string().max(20_000),
	/** 正文支持的 Markdown 写法说明，由渲染器给出。 */
	syntax: z.string(),
	channels: z.array(z.strictObject({ key: channelSchema, name: z.string(), note: z.string() })),
	/** 已有标签及使用次数，写新文章时尽量复用。 */
	tags: z.array(tagCountSchema),
	/** 已有系列及各自的篇数。 */
	series: z.array(z.strictObject({ name: z.string(), count: z.number().int().min(1) })),
});
export type WritingGuide = z.infer<typeof writingGuideSchema>;
export const writingGuideInputSchema = z.strictObject({
	conventions: writingGuideSchema.shape.conventions,
});

/**
 * 前台构建用的内容快照：只含已发布的内容，以及它们引用到的媒体。
 * 文章、短记与相册按发布时间倒序，作品、友链与页面按 sort 升序。
 */
export const exportSnapshotSchema = z.strictObject({
	generatedAt: timestampSchema,
	site: siteSettingsSchema,
	posts: z.array(postSchema.extend({ comments: z.array(publicCommentSchema) })),
	guestbookComments: z.array(publicCommentSchema),
	notes: z.array(noteSchema),
	albums: z.array(albumSchema),
	projects: z.array(projectSchema),
	friends: z.array(friendSchema),
	pages: z.array(pageSchema),
	media: z.array(mediaSchema),
});
export type ExportSnapshot = z.infer<typeof exportSnapshotSchema>;

export const postRevisionListResponseSchema = itemsResponseSchema(postRevisionSummarySchema);
export const projectListResponseSchema = itemsResponseSchema(projectSchema);
export const friendListResponseSchema = itemsResponseSchema(friendSchema);
export const pageListResponseSchema = itemsResponseSchema(pageSchema);
export const apiTokenListResponseSchema = itemsResponseSchema(apiTokenSchema);
/** 部署记录按时间倒序，只保留最近的一批。 */
export const deployListResponseSchema = itemsResponseSchema(deployRecordSchema);
