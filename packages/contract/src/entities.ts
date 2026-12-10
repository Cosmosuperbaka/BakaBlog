import { z } from 'zod';

// 时间一律是 UTC 的 ISO 8601 字符串；ID 由服务端生成，对外只当不透明字符串用。
export const timestampSchema = z.iso.datetime();
export const idSchema = z.string().min(1).max(64);

/** 只含小写字母、数字与连字符，直接用作前台 URL 路径段。 */
export const slugSchema = z
	.string()
	.min(1)
	.max(96)
	.regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/);

/** 栏目：生活向与技术向在前台有各自的版式，所以是枚举而不是自由标签。 */
export const channelSchema = z.enum(['life', 'tech']);
export type Channel = z.infer<typeof channelSchema>;

export const publishStatusSchema = z.enum(['draft', 'published']);
export type PublishStatus = z.infer<typeof publishStatusSchema>;

export const tagSchema = z.string().trim().min(1).max(24);

/** 对已上传媒体的引用；alt 跟着使用场景走，不存在媒体本身上。 */
export const mediaRefSchema = z.strictObject({
	mediaId: idSchema,
	alt: z.string().max(200),
});
export type MediaRef = z.infer<typeof mediaRefSchema>;

export const mediaMimeSchema = z.enum([
	'image/png',
	'image/jpeg',
	'image/webp',
	'image/avif',
	'image/gif',
]);

export const mediaSchema = z.strictObject({
	id: idSchema,
	filename: z.string().min(1).max(160),
	mime: mediaMimeSchema,
	size: z.number().int().positive(),
	width: z.number().int().positive(),
	height: z.number().int().positive(),
	sha256: z.string().length(64),
	/**
	 * 站内相对路径，形如 `/media/<id>/<filename>`。
	 * 正文 Markdown 里的图片也写这个路径；前台构建时把文件落到产物里并保持同一路径。
	 */
	path: z.string().startsWith('/media/'),
	createdAt: timestampSchema,
});
export type Media = z.infer<typeof mediaSchema>;

export const seriesRefSchema = z.strictObject({
	name: z.string().trim().min(1).max(60),
	/** 在系列里的次序，从 1 起。 */
	order: z.number().int().min(1),
});

const postFields = {
	slug: slugSchema,
	title: z.string().trim().min(1).max(120),
	/** 列表、搜索结果与分享卡片上的摘要。 */
	summary: z.string().trim().max(300),
	channel: channelSchema,
	tags: z.array(tagSchema).max(12),
	series: seriesRefSchema.nullable(),
	cover: mediaRefSchema.nullable(),
	/** Markdown 正文。 */
	body: z.string().max(400_000),
	pinned: z.boolean(),
};

export const postSchema = z.strictObject({
	id: idSchema,
	...postFields,
	status: publishStatusSchema,
	/** 首次发布的时间；撤回后保留，重新发布不改。 */
	publishedAt: timestampSchema.nullable(),
	createdAt: timestampSchema,
	updatedAt: timestampSchema,
});
export type Post = z.infer<typeof postSchema>;

export const postSummarySchema = postSchema.omit({ body: true });
export type PostSummary = z.infer<typeof postSummarySchema>;

export const postCreateSchema = z.strictObject({
	title: postFields.title,
	body: postFields.body,
	channel: postFields.channel,
	/** 省略时由服务端生成；中文标题无法转写，Agent 发文时应自己给出。 */
	slug: postFields.slug.optional(),
	summary: postFields.summary.optional(),
	tags: postFields.tags.optional(),
	series: postFields.series.optional(),
	cover: postFields.cover.optional(),
	pinned: postFields.pinned.optional(),
});
export type PostCreate = z.infer<typeof postCreateSchema>;

export const postUpdateSchema = z.strictObject(postFields).partial();
export type PostUpdate = z.infer<typeof postUpdateSchema>;

/** 文章每次保存留下的历史版本。 */
export const postRevisionSchema = z.strictObject({
	id: idSchema,
	postId: idSchema,
	title: postFields.title,
	body: postFields.body,
	/** 这次保存来自谁：管理界面，或某个令牌的名字。 */
	author: z.string().max(80),
	createdAt: timestampSchema,
});
export type PostRevision = z.infer<typeof postRevisionSchema>;

/** 短记：不带标题的生活片段，文字加最多九张图。 */
const noteFields = {
	body: z.string().trim().min(1).max(2000),
	images: z.array(mediaRefSchema).max(9),
};

export const noteSchema = z.strictObject({
	id: idSchema,
	...noteFields,
	status: publishStatusSchema,
	publishedAt: timestampSchema.nullable(),
	createdAt: timestampSchema,
	updatedAt: timestampSchema,
});
export type Note = z.infer<typeof noteSchema>;

export const noteCreateSchema = z.strictObject({
	body: noteFields.body,
	images: noteFields.images.optional(),
	/** 短记默认直接发布，传 draft 才存为草稿。 */
	status: publishStatusSchema.optional(),
});
export type NoteCreate = z.infer<typeof noteCreateSchema>;

export const noteUpdateSchema = z.strictObject(noteFields).partial();
export type NoteUpdate = z.infer<typeof noteUpdateSchema>;

const friendFields = {
	name: z.string().trim().min(1).max(40),
	url: z.url(),
	avatarUrl: z.url().nullable(),
	description: z.string().trim().max(120),
	/** 升序排列。 */
	sort: z.number().int(),
};

export const friendSchema = z.strictObject({ id: idSchema, ...friendFields });
export type Friend = z.infer<typeof friendSchema>;
export const friendInputSchema = z.strictObject(friendFields);
export type FriendInput = z.infer<typeof friendInputSchema>;

/** 独立页面只有固定的几张，不开放任意新建。 */
export const pageKeySchema = z.enum(['about']);
export type PageKey = z.infer<typeof pageKeySchema>;

const pageFields = {
	title: z.string().trim().min(1).max(60),
	body: z.string().max(100_000),
};
export const pageSchema = z.strictObject({
	key: pageKeySchema,
	...pageFields,
	updatedAt: timestampSchema,
});
export type Page = z.infer<typeof pageSchema>;
export const pageInputSchema = z.strictObject(pageFields);
export type PageInput = z.infer<typeof pageInputSchema>;

export const siteSettingsSchema = z.strictObject({
	title: z.string().trim().min(1).max(40),
	subtitle: z.string().trim().max(80),
	/** 首页的 meta description，也是分享卡片的默认文案。 */
	description: z.string().trim().max(200),
	author: z.strictObject({
		name: z.string().trim().min(1).max(40),
		bio: z.string().trim().max(200),
		avatar: mediaRefSchema.nullable(),
		links: z
			.array(z.strictObject({ label: z.string().trim().min(1).max(24), url: z.url() }))
			.max(8),
	}),
});
export type SiteSettings = z.infer<typeof siteSettingsSchema>;

/** 部署设置含钩子地址，只在管理接口里出现，不进导出快照。 */
export const deploySettingsSchema = z.strictObject({
	/** 前台托管平台的构建钩子；为空时发布不触发重建。 */
	hookUrl: z.url().nullable(),
	/** 文章或短记的发布状态变化后自动触发。 */
	autoDeploy: z.boolean(),
});
export type DeploySettings = z.infer<typeof deploySettingsSchema>;

export const deployRecordSchema = z.strictObject({
	id: idSchema,
	/** manual：手动触发；publish：发布状态变化自动触发。 */
	trigger: z.enum(['manual', 'publish']),
	/** 触发者：管理界面，或某个令牌的名字。 */
	actor: z.string().max(80),
	ok: z.boolean(),
	httpStatus: z.number().int().nullable(),
	message: z.string().max(500),
	createdAt: timestampSchema,
});
export type DeployRecord = z.infer<typeof deployRecordSchema>;

/** 令牌权限范围；MCP 工具与 HTTP 接口用同一套。 */
export const tokenScopeSchema = z.enum([
	'content:read',
	'content:write',
	'content:publish',
	'media:write',
	'site:deploy',
]);
export type TokenScope = z.infer<typeof tokenScopeSchema>;

export const apiTokenSchema = z.strictObject({
	id: idSchema,
	name: z.string().trim().min(1).max(60),
	scopes: z.array(tokenScopeSchema).min(1),
	/** 明文令牌的前几位，用来在列表里认出它。 */
	prefix: z.string().max(16),
	expiresAt: timestampSchema.nullable(),
	lastUsedAt: timestampSchema.nullable(),
	createdAt: timestampSchema,
});
export type ApiToken = z.infer<typeof apiTokenSchema>;

export const apiTokenCreateSchema = z.strictObject({
	name: apiTokenSchema.shape.name,
	scopes: apiTokenSchema.shape.scopes,
	expiresAt: timestampSchema.nullable().optional(),
});
export type ApiTokenCreate = z.infer<typeof apiTokenCreateSchema>;
