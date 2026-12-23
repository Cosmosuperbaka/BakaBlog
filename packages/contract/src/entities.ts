import { z } from 'zod';
import { limits } from './limits.ts';

// 时间一律是 UTC 的 ISO 8601 字符串；ID 由服务端生成，对外只当不透明字符串用。
export const timestampSchema = z.iso.datetime();
export const idSchema = z.string().min(1).max(64);

/** 只含小写字母、数字与连字符，直接用作前台 URL 路径段。 */
export const slugSchema = z
	.string()
	.min(1)
	.max(96)
	.regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/);

/** 文章的分类名。可选的分类由站长在站点设置里维护，文章只能用其中的一个。 */
export const categorySchema = z.string().trim().min(1).max(12);

/** 定时中的文章到点由服务端自动发布。 */
export const postStatusSchema = z.enum(['draft', 'scheduled', 'published']);
export type PostStatus = z.infer<typeof postStatusSchema>;

/** 文章由谁新建：站长在管理界面里写的，或 Agent 经令牌写的。之后由谁修改都不变。 */
export const postOriginSchema = z.enum(['manual', 'agent']);
export type PostOrigin = z.infer<typeof postOriginSchema>;

export const tagSchema = z.string().trim().min(1).max(24);

// 保留首次出现的顺序，历史数据读出时也去重。上限按去重前的输入计算。
const tagsSchema = z
	.array(tagSchema)
	.max(limits.tags)
	.overwrite((tags) => [...new Set(tags)]);

/** 每次成功写入加 1，与文章的历史修订无关。 */
export const contentVersionSchema = z.int().positive();
export const contentPreconditionSchema = z.strictObject({ expectedVersion: contentVersionSchema });
export type ContentPrecondition = z.infer<typeof contentPreconditionSchema>;

/** 对已上传媒体的引用；alt 跟着使用场景走，不存在媒体本身上。 */
export const mediaRefSchema = z.strictObject({
	mediaId: idSchema,
	alt: z.string().max(200),
});
export type MediaRef = z.infer<typeof mediaRefSchema>;

export const maxImagePixels = 64_000_000;

export const mediaMimeSchema = z.enum([
	'image/png',
	'image/jpeg',
	'image/webp',
	'image/avif',
	'image/gif',
]);
/** 这几种格式写给人看的名字，与不收的文件怎么说。后台上传前就能看出来，服务端按文件头认。 */
export const imageFormats = 'PNG、JPEG、WebP、AVIF、GIF';
export const refusedImage = {
	heic: '这是 HEIC 照片，浏览器大多打不开，请先转成 JPEG',
	other: `只收 ${imageFormats} 图片`,
} as const;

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

/** 一处用到某个媒体的地方。 */
export const mediaUsageSchema = z.strictObject({
	/** revision：文章现在不用它了，历史版本里还有。 */
	kind: z.enum(['post', 'about', 'settings', 'revision']),
	/** 所在文章的 ID；关于页与站点设置没有 ID。 */
	id: idSchema.nullable(),
	/** 给人看的称呼，例如文章标题。 */
	label: z.string().max(120),
	/** 所在的文章是否在回收站里；其他类型恒为 false。 */
	trashed: z.boolean(),
});
export type MediaUsage = z.infer<typeof mediaUsageSchema>;

/** 新填的网址只收网页地址：`javascript:` 之类的，读者一点就会在博客域名下执行。读出已存的不看协议，免得一条旧的让整份读不出来。 */
const webUrl = z.url({ protocol: /^https?$/ });

const postFields = {
	commentsEnabled: z.boolean(),
	slug: slugSchema,
	title: z.string().trim().min(1).max(limits.title),
	/** 列表、搜索结果与分享卡片上的摘要。 */
	summary: z.string().trim().max(limits.summary),
	category: categorySchema,
	tags: tagsSchema,
	cover: mediaRefSchema.nullable(),
	/** Markdown 正文。 */
	body: z.string().max(400_000),
	/** 文章首发在别处时填原文地址，前台的规范链接指向它。 */
	canonicalUrl: z.url().nullable(),
};

export const postFormSchema = z.strictObject({
	...postFields,
	canonicalUrl: webUrl.nullable(),
});
export type PostForm = z.infer<typeof postFormSchema>;

export const postSchema = z.strictObject({
	version: contentVersionSchema,
	id: idSchema,
	...postFields,
	origin: postOriginSchema,
	status: postStatusSchema,
	/** 定时发布的时间；只在 status 为 scheduled 时非空。 */
	scheduledAt: timestampSchema.nullable(),
	/** 设定这次定时的人（管理界面，或某个令牌的名字），与 scheduledAt 同时非空；到点发布与部署都记在此人名下。 */
	scheduledBy: z.string().max(80).nullable(),
	/** 首次发布的时间；撤回后保留，重新发布不改。 */
	publishedAt: timestampSchema.nullable(),
	/** 标题或正文最近一次改动的时间；前台据此显示「更新于」。 */
	contentUpdatedAt: timestampSchema,
	/** 发布后改过 slug 时，旧 slug 记在这里，前台为它们生成跳转页。 */
	previousSlugs: z.array(slugSchema).max(limits.previousSlugs),
	/** 移入回收站的时间；非空即在回收站里，不出现在普通列表与快照中。 */
	deletedAt: timestampSchema.nullable(),
	createdAt: timestampSchema,
	updatedAt: timestampSchema,
});
export type Post = z.infer<typeof postSchema>;

export const postSummarySchema = postSchema.omit({ body: true });
export type PostSummary = z.infer<typeof postSummarySchema>;

export const postCreateSchema = z.strictObject({
	title: postFields.title,
	body: postFields.body,
	category: postFields.category,
	/** 省略时由服务端生成；中文标题无法转写，Agent 发文时应自己给出。 */
	slug: postFields.slug.optional(),
	summary: postFields.summary.optional(),
	tags: postFields.tags.optional(),
	cover: postFields.cover.optional(),
	commentsEnabled: postFields.commentsEnabled.optional(),
	canonicalUrl: postFormSchema.shape.canonicalUrl.optional(),
});
export type PostCreate = z.infer<typeof postCreateSchema>;

export const postPatchSchema = postFormSchema.partial();
export type PostPatch = z.infer<typeof postPatchSchema>;
export const postUpdateSchema = postPatchSchema.extend(contentPreconditionSchema.shape);
export type PostUpdate = z.infer<typeof postUpdateSchema>;

/** 定时发布的时间必须在将来。可以按自己的时区写，存下来的仍是 UTC。 */
export const postScheduleSchema = contentPreconditionSchema.extend({
	at: z.iso.datetime({ offset: true }),
});
export type PostSchedule = z.infer<typeof postScheduleSchema>;

/**
 * 文章保存后留下的历史版本。
 * 同一个操作者的连续保存合并成一个版本：从这个版本的第一次保存算起十分钟内都并入它，之后另起一个；
 * 换了操作者（管理界面与每个令牌各算一个，同名的令牌也分开算）、文章刚被发布、刚恢复过历史版本，
 * 或者一次删掉超过两百字，也另起一个：发布时的、恢复之前的与误删的内容因此都能找回。
 */
export const postRevisionSchema = z.strictObject({
	id: idSchema,
	postId: idSchema,
	title: postFields.title,
	body: postFields.body,
	/** 这次保存来自谁：管理界面，或某个令牌的名字。 */
	author: z.string().max(80),
	/** 这个版本最后一次保存的时间。 */
	createdAt: timestampSchema,
});
export type PostRevision = z.infer<typeof postRevisionSchema>;

/** 历史版本列表里的一项：不带正文，带字数，正文按需另取。 */
export const postRevisionSummarySchema = postRevisionSchema.omit({ body: true }).extend({
	words: z.number().int().nonnegative(),
});
export type PostRevisionSummary = z.infer<typeof postRevisionSummarySchema>;

/** 发布前检查发现的问题。error 应当改掉，warning 建议改，hint 仅供参考。 */
export const lintIssueSchema = z.strictObject({
	level: z.enum(['error', 'warning', 'hint']),
	/** 规则的稳定标识，例如 media-missing。 */
	code: z.string().min(1).max(40),
	message: z.string().max(300),
	/** 问题所在的正文行号，从 1 起；与具体行无关时为空。 */
	line: z.number().int().min(1).nullable(),
});
export type LintIssue = z.infer<typeof lintIssueSchema>;

export const textStatsSchema = z.strictObject({
	/** 字数：汉字按字计，西文与数字按词计，代码与公式不计。 */
	words: z.number().int().min(0),
	readingMinutes: z.number().int().min(1),
	images: z.number().int().min(0),
});
export type TextStats = z.infer<typeof textStatsSchema>;

export const postCheckSchema = z.strictObject({
	issues: z.array(lintIssueSchema),
	stats: textStatsSchema,
});
export type PostCheck = z.infer<typeof postCheckSchema>;

/** 带着这些问题的正文不能公开：发布、设定时、修改已公开的正文都会被拒绝。关于页可以是空的。 */
export const unpublishable: ReadonlySet<string> = new Set(['body-empty', 'media-missing']);

const friendFields = {
	name: z.string().trim().min(1).max(40),
	url: z.url(),
	avatarUrl: z.url().nullable(),
	description: z.string().trim().max(limits.friendDescription),
	/** 升序排列。 */
	sort: z.number().int(),
};

export const friendSchema = z.strictObject({
	id: idSchema,
	version: contentVersionSchema,
	...friendFields,
});
export type Friend = z.infer<typeof friendSchema>;
export const friendInputSchema = z.strictObject({
	...friendFields,
	url: webUrl,
	avatarUrl: webUrl.nullable(),
});
export type FriendInput = z.infer<typeof friendInputSchema>;
export const friendUpdateSchema = friendInputSchema.extend(contentPreconditionSchema.shape);
export type FriendUpdate = z.infer<typeof friendUpdateSchema>;

/** 关于页只有一份，地址固定；开头的引文在前台排成题句，每个二级标题排成一节。 */
export const aboutSchema = z.strictObject({
	version: contentVersionSchema,
	body: z.string().max(100_000),
	updatedAt: timestampSchema,
});
export type About = z.infer<typeof aboutSchema>;
export const aboutUpdateSchema = contentPreconditionSchema.extend({
	body: aboutSchema.shape.body,
});
export type AboutUpdate = z.infer<typeof aboutUpdateSchema>;

function isTimeZone(value: string): boolean {
	try {
		new Intl.DateTimeFormat('en', { timeZone: value });
		return true;
	} catch {
		return false;
	}
}

/** 文章的授权方式；reserved 表示保留所有权利，其余是知识共享协议 4.0 的各个版本与 CC0。 */
export const licenseSchema = z.enum([
	'reserved',
	'cc-by',
	'cc-by-sa',
	'cc-by-nd',
	'cc-by-nc',
	'cc-by-nc-sa',
	'cc-by-nc-nd',
	'cc0',
]);
export type License = z.infer<typeof licenseSchema>;

export const siteSettingsSchema = z.strictObject({
	version: contentVersionSchema,
	commentsEnabled: z.boolean(),
	/** 关于页底部的留言板。 */
	guestbookEnabled: z.boolean(),
	/** 友链页的申请表单。 */
	friendApplyEnabled: z.boolean(),
	/** 可选的分类，按这个顺序列出。仍有文章（含回收站里的）在用的分类不能去掉。 */
	categories: z
		.array(categorySchema)
		.min(1)
		.max(limits.categories)
		.refine((names) => new Set(names).size === names.length, '分类不能重名'),
	title: z.string().trim().min(1).max(40),
	subtitle: z.string().trim().max(80),
	/** 首页的 meta description，也是分享卡片的默认文案。 */
	description: z.string().trim().max(limits.siteDescription),
	/** 前台显示日期所用的时区，IANA 名称，例如 Asia/Shanghai。 */
	timezone: z.string().max(64).refine(isTimeZone, '不是有效的时区名称'),
	author: z.strictObject({
		name: z.string().trim().min(1).max(40),
		bio: z.string().trim().max(200),
		avatar: mediaRefSchema.nullable(),
		links: z
			.array(z.strictObject({ label: z.string().trim().min(1).max(24), url: z.url() }))
			.max(limits.authorLinks),
	}),
	/** 页脚的各项内容，留空即不显示。 */
	footer: z.strictObject({
		/** ICP 备案号。 */
		icp: z.string().trim().max(40),
		/** 公安联网备案号。 */
		police: z.string().trim().max(60),
		/** 建站年份，版权年份从它算起。 */
		since: z.number().int().min(1990).max(2100).nullable(),
		/** 页脚的一句附言。 */
		note: z.string().trim().max(120),
	}),
	license: licenseSchema,
	/** 访问统计；只在前台页面上加载所填的脚本。 */
	analytics: z
		.strictObject({
			provider: z.enum(['umami', 'plausible']),
			scriptUrl: z.url(),
			siteId: z.string().trim().min(1).max(80),
		})
		.nullable(),
	/** 各搜索引擎站长平台给的验证码，留空即不输出对应标签。 */
	verification: z.strictObject({
		google: z.string().trim().max(100),
		bing: z.string().trim().max(100),
		baidu: z.string().trim().max(100),
	}),
});
export type SiteSettings = z.infer<typeof siteSettingsSchema>;
const { author, analytics } = siteSettingsSchema.shape;
const authorLink = author.shape.links.element;
/** 作者的联系方式：网页，或 `mailto:` 开头的邮箱。 */
const contactUrl = z
	.string()
	.trim()
	.regex(/^(?:https?:\/\/|mailto:)/i)
	.pipe(z.url());
export const siteSettingsUpdateSchema = siteSettingsSchema.omit({ version: true }).extend({
	...contentPreconditionSchema.shape,
	author: author.extend({
		links: z.array(authorLink.extend({ url: contactUrl })).max(limits.authorLinks),
	}),
	analytics: analytics.unwrap().extend({ scriptUrl: webUrl }).nullable(),
	/** 改了名的分类，旧名对新名。用着旧名的文章会一起改，不给就当作去掉旧的、另加新的。 */
	categoryRenames: z.record(categorySchema, categorySchema).default({}),
});
export type SiteSettingsUpdate = z.infer<typeof siteSettingsUpdateSchema>;

/** 部署设置含钩子地址，只在管理接口里出现，不进导出快照。 */
export const deploySettingsSchema = z.strictObject({
	version: contentVersionSchema,
	/** 前台托管平台的构建钩子；为空时发布不触发重建。 */
	hookUrl: z.url().nullable(),
	/** 公开内容变化后自动触发。 */
	autoDeploy: z.boolean(),
});
export type DeploySettings = z.infer<typeof deploySettingsSchema>;
export const deploySettingsUpdateSchema = deploySettingsSchema
	.omit({ version: true })
	.extend(contentPreconditionSchema.shape);
export type DeploySettingsUpdate = z.infer<typeof deploySettingsUpdateSchema>;

export const deployRecordSchema = z.strictObject({
	id: idSchema,
	/** manual：手动触发；publish：公开内容变化自动触发；schedule：定时发布到点后触发。 */
	trigger: z.enum(['manual', 'publish', 'schedule']),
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
	'comments:read',
	'comments:write',
	'content:read',
	'content:write',
	'content:publish',
	'media:write',
	'site:build',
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

/** 操作记录里的动作，写作「对象.动作」。 */
export const activityActionSchema = z.enum([
	'comment.moderate',
	'comment.delete',
	'comment.reply',
	'auth.login',
	'auth.login_failed',
	'post.create',
	'post.update',
	'post.publish',
	'post.unpublish',
	'post.schedule',
	'post.trash',
	'post.restore',
	'post.purge',
	'post.revision_restore',
	'friend.create',
	'friend.update',
	'friend.delete',
	'friend.approve',
	'friend.reject',
	'about.update',
	'media.upload',
	'media.delete',
	'settings.update',
	'guide.update',
	'token.create',
	'token.delete',
	'deploy.trigger',
	'backup.download',
]);
export type ActivityAction = z.infer<typeof activityActionSchema>;

/** 一条操作记录：谁在什么时候对什么做了什么。Agent 经令牌做的事也记在这里。 */
export const activitySchema = z.strictObject({
	id: idSchema,
	action: activityActionSchema,
	/** 操作者：管理界面，或某个令牌的名字。 */
	actor: z.string().max(80),
	/** 被操作对象的称呼，例如文章标题；没有具体对象时为空串。 */
	subject: z.string().max(120),
	/** 被操作对象的 ID，对象删除后仍保留。 */
	subjectId: idSchema.nullable(),
	createdAt: timestampSchema,
});
export type Activity = z.infer<typeof activitySchema>;
