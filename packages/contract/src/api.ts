import { z } from 'zod';
import { activityGroupSchema } from './activity.ts';
import { commentListItemSchema, commentStatusSchema, publicCommentSchema } from './comments.ts';
import {
	aboutSchema,
	activitySchema,
	apiTokenSchema,
	categorySchema,
	contentPreconditionSchema,
	contentVersionSchema,
	deployRecordSchema,
	friendSchema,
	idSchema,
	mediaSchema,
	mediaUsageSchema,
	postRevisionSummarySchema,
	postSchema,
	postStatusSchema,
	postSummarySchema,
	siteSettingsSchema,
	tagSchema,
	timestampSchema,
} from './entities.ts';
import { friendApplicationSchema } from './friends.ts';
import { limits } from './limits.ts';
import { cmsUrl } from './routes.ts';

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
		/** 逐字段给出问题，键是字段路径：填得不对，或地址已被别的文章占用。 */
		fields: z.record(z.string(), z.string()).optional(),
	}),
});

const searchSchema = z.string().trim().max(limits.search);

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
	category: categorySchema.optional(),
	status: postStatusSchema.optional(),
	tag: tagSchema.optional(),
	/**
	 * 在标题、摘要、正文与地址里做子串匹配，用过的旧地址也算。
	 * 贴进一篇文章的网址或 `/posts/…/` 这样的路径时，只列那一篇。
	 */
	q: searchSchema.optional(),
});
export type PostListQuery = z.infer<typeof postListQuerySchema>;
/** 普通列表与回收站列表都用这个形状；回收站按移入时间倒序。 */
export const postListResponseSchema = listResponseSchema(postSummarySchema);

export const mediaListQuerySchema = z.strictObject({
	...pagingQuery,
	/** 在文件名里做子串匹配。 */
	q: searchSchema.optional(),
	/** unused：只列哪里都没用到的媒体，历史版本里还有的不算。 */
	usage: z.enum(['all', 'unused']).default('all'),
});
export const mediaListResponseSchema = listResponseSchema(mediaSchema);
export const mediaUsageResponseSchema = itemsResponseSchema(mediaUsageSchema);
export const mediaDeleteQuerySchema = z.strictObject({
	/** 只剩历史版本里还有的媒体，写上 ignore 才删；恢复到那些版本时会缺图。 */
	history: z.literal('ignore').optional(),
});
export type MediaDeleteQuery = z.infer<typeof mediaDeleteQuerySchema>;

export const tagCountSchema = z.strictObject({ tag: tagSchema, count: z.number().int().min(1) });
export const tagListResponseSchema = z.strictObject({ items: z.array(tagCountSchema) });

export const loginRequestSchema = z.strictObject({ password: z.string().min(1).max(200) });
export const authResponseSchema = z.strictObject({ authenticated: z.boolean() });
/** 网站来源：协议、主机与端口，后面什么都不带。 */
const originSchema = z
	.url({ protocol: /^https?$/ })
	.refine((value) => URL.parse(value)?.origin === value);
export const sessionResponseSchema = authResponseSchema.extend({
	readerOrigin: originSchema.nullable(),
});

/** 明文令牌只在创建的这一次响应里出现。 */
export const apiTokenCreatedSchema = z.strictObject({
	token: z.string(),
	record: apiTokenSchema,
});
export type ApiTokenCreated = z.infer<typeof apiTokenCreatedSchema>;

export const statsResponseSchema = z.strictObject({
	posts: z.strictObject({
		draft: z.number().int().min(0),
		scheduled: z.number().int().min(0),
		published: z.number().int().min(0),
		trashed: z.number().int().min(0),
	}),
	/** 等待审核的留言与友链申请。 */
	pendingComments: z.number().int().min(0),
	pendingFriendApplications: z.number().int().min(0),
	media: z.number().int().min(0),
	/** 全部媒体文件的字节数。 */
	mediaBytes: z.number().int().min(0),
	/** 已发布文章的总字数，算法与发布前检查里的字数一致。 */
	words: z.number().int().min(0),
	/**
	 * 最近一次成功部署之后，有多少处公开内容变了而前台还没同步。
	 * 同一个对象改多少次都只算一处：每篇文章、每条友链、每条留言各算一处，关于页与站点设置各算一处。
	 */
	pendingChanges: z.number().int().min(0),
	lastDeploy: deployRecordSchema.nullable(),
});
export type StatsResponse = z.infer<typeof statsResponseSchema>;

export const activityListQuerySchema = z.strictObject({
	...pagingQuery,
	group: activityGroupSchema.optional(),
	q: searchSchema.optional(),
});
/** 操作记录按时间倒序。 */
export const activityListResponseSchema = listResponseSchema(activitySchema);

/**
 * 给 Agent 的写作说明：站长自己写的约定，加上由系统给出的事实。
 * 管理界面的「写作约定」页编辑的是 conventions。
 */
export const writingGuideSchema = z.strictObject({
	version: contentVersionSchema,
	/** 站长写的约定，Markdown；例如语气、标签的用法、哪些事要先问。 */
	conventions: z.string().max(limits.conventions),
	/** 正文支持的 Markdown 写法说明，由渲染器给出。 */
	syntax: z.string(),
	/** 文章可用的分类。 */
	categories: z.array(categorySchema),
	/** 已有标签及使用次数，写新文章时尽量复用。 */
	tags: z.array(tagCountSchema),
});
export type WritingGuide = z.infer<typeof writingGuideSchema>;
export const writingGuideUpdateSchema = contentPreconditionSchema.extend({
	conventions: writingGuideSchema.shape.conventions,
});
export type WritingGuideUpdate = z.infer<typeof writingGuideUpdateSchema>;

/**
 * 前台构建用的内容快照：只含已发布的内容，以及它们引用到的媒体。
 * 文章按发布时间倒序，友链按 sort 升序。
 */
export const exportSnapshotSchema = z.strictObject({
	generatedAt: timestampSchema,
	/** 读者的留言与友链申请交到 url 这台 CMS，只收从 readerOrigin 的页面来的；没有开放投稿时是 null。 */
	submissions: z
		.strictObject({
			url: z.string().refine((value) => cmsUrl(value) === value),
			readerOrigin: originSchema,
		})
		.nullable(),
	site: siteSettingsSchema,
	posts: z.array(postSchema.extend({ comments: z.array(publicCommentSchema) })),
	guestbookComments: z.array(publicCommentSchema),
	friends: z.array(friendSchema),
	about: aboutSchema,
	media: z.array(mediaSchema),
});
export type ExportSnapshot = z.infer<typeof exportSnapshotSchema>;

export const postRevisionListResponseSchema = itemsResponseSchema(postRevisionSummarySchema);
export const friendListResponseSchema = itemsResponseSchema(friendSchema);
/** 友链申请按提交时间倒序。 */
export const friendApplicationListResponseSchema = itemsResponseSchema(friendApplicationSchema);
export const apiTokenListResponseSchema = itemsResponseSchema(apiTokenSchema);
/** 部署记录按时间倒序，只保留最近的一批。 */
export const deployListResponseSchema = itemsResponseSchema(deployRecordSchema);
