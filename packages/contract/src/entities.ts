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

/** 栏目的名称与取向；管理界面和给 Agent 的写作说明都用这一份。 */
export const channelNotes: Record<Channel, { name: string; note: string }> = {
	life: { name: '生活', note: '日常、出行、读书观影一类的随笔。版式偏散文，段首缩进。' },
	tech: { name: '技术', note: '教程、排错记录与方案分析。版式带目录，适合代码、表格与公式。' },
};

export const publishStatusSchema = z.enum(['draft', 'published']);
export type PublishStatus = z.infer<typeof publishStatusSchema>;

/** 文章多一个「定时」状态：到点由服务端自动发布。 */
export const postStatusSchema = z.enum(['draft', 'scheduled', 'published']);
export type PostStatus = z.infer<typeof postStatusSchema>;

export const tagSchema = z.string().trim().min(1).max(24);

// 保留首次出现的顺序，历史数据读出时也去重。上限按去重前的输入计算。
function tagsSchema(limit: number) {
	return z
		.array(tagSchema)
		.max(limit)
		.overwrite((tags) => [...new Set(tags)]);
}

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
	kind: z.enum(['post', 'note', 'album', 'project', 'page', 'settings']),
	/** 所在对象的 ID；站点设置没有 ID。 */
	id: idSchema.nullable(),
	/** 给人看的称呼，例如文章标题。 */
	label: z.string().max(120),
	/** 所在的文章是否在回收站里；其他类型恒为 false。 */
	trashed: z.boolean(),
});
export type MediaUsage = z.infer<typeof mediaUsageSchema>;

export const seriesRefSchema = z.strictObject({
	name: z.string().trim().min(1).max(60),
	/** 在系列里的次序，从 1 起。 */
	order: z.number().int().min(1),
});

const postFields = {
	commentsEnabled: z.boolean(),
	slug: slugSchema,
	title: z.string().trim().min(1).max(120),
	/** 列表、搜索结果与分享卡片上的摘要。 */
	summary: z.string().trim().max(300),
	channel: channelSchema,
	tags: tagsSchema(12),
	series: seriesRefSchema.nullable(),
	cover: mediaRefSchema.nullable(),
	/** Markdown 正文。 */
	body: z.string().max(400_000),
	pinned: z.boolean(),
	/** 文章首发在别处时填原文地址，前台的规范链接指向它。 */
	canonicalUrl: z.url().nullable(),
};

/** 一篇文章最多记住这么多个旧地址，超出时丢掉最早的。 */
export const PREVIOUS_SLUGS_LIMIT = 20;

export const postFormSchema = z.strictObject(postFields);
export type PostForm = z.infer<typeof postFormSchema>;

export const postSchema = z.strictObject({
	version: contentVersionSchema,
	id: idSchema,
	...postFields,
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
	previousSlugs: z.array(slugSchema).max(PREVIOUS_SLUGS_LIMIT),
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
	channel: postFields.channel,
	/** 省略时由服务端生成；中文标题无法转写，Agent 发文时应自己给出。 */
	slug: postFields.slug.optional(),
	summary: postFields.summary.optional(),
	tags: postFields.tags.optional(),
	series: postFields.series.optional(),
	cover: postFields.cover.optional(),
	pinned: postFields.pinned.optional(),
	commentsEnabled: postFields.commentsEnabled.optional(),
	canonicalUrl: postFields.canonicalUrl.optional(),
});
export type PostCreate = z.infer<typeof postCreateSchema>;

export const postPatchSchema = postFormSchema.partial();
export type PostPatch = z.infer<typeof postPatchSchema>;
export const postUpdateSchema = postPatchSchema.extend(contentPreconditionSchema.shape);
export type PostUpdate = z.infer<typeof postUpdateSchema>;

/** 定时发布的时间必须在将来。 */
export const postScheduleSchema = contentPreconditionSchema.extend({ at: timestampSchema });
export type PostSchedule = z.infer<typeof postScheduleSchema>;

/** 每篇文章最多保留这么多个历史版本，超出时丢掉最早的；最近一次发布时的那个版本不受此限，始终保留。 */
export const REVISIONS_PER_POST = 200;

/**
 * 文章保存后留下的历史版本。
 * 同一个操作者的连续保存合并成一个版本：从这个版本的第一次保存算起十分钟内都并入它，之后另起一个；
 * 换了操作者（管理界面与每个令牌各算一个，同名的令牌也分开算）、文章刚被发布、或刚恢复过历史版本，也另起一个：
 * 发布时的内容与恢复之前的内容因此都能找回。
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

/** 短记：不带标题的生活片段，文字加最多九张图。 */
const noteFields = {
	body: z.string().trim().min(1).max(2000),
	images: z.array(mediaRefSchema).max(9),
};

export const noteSchema = z.strictObject({
	id: idSchema,
	version: contentVersionSchema,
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

export const notePatchSchema = z.strictObject(noteFields).partial();
export const noteUpdateSchema = notePatchSchema.extend(contentPreconditionSchema.shape);
export type NoteUpdate = z.infer<typeof noteUpdateSchema>;

/** 相册里的一张照片。 */
export const albumPhotoSchema = z.strictObject({
	mediaId: idSchema,
	alt: z.string().max(200),
	/** 显示在照片旁的说明。 */
	caption: z.string().trim().max(200),
});
export type AlbumPhoto = z.infer<typeof albumPhotoSchema>;

/** 相册：一组照片加一段说明，照片按数组顺序排列。 */
const albumFields = {
	slug: slugSchema,
	title: z.string().trim().min(1).max(80),
	description: z.string().trim().max(500),
	/** 拍摄的时间，自由文本，例如「2026 年秋」。 */
	period: z.string().trim().max(40),
	/** 拍摄的地点，自由文本。 */
	place: z.string().trim().max(40),
	cover: mediaRefSchema.nullable(),
	photos: z.array(albumPhotoSchema).max(200),
};

export const albumSchema = z.strictObject({
	id: idSchema,
	version: contentVersionSchema,
	...albumFields,
	status: publishStatusSchema,
	publishedAt: timestampSchema.nullable(),
	createdAt: timestampSchema,
	updatedAt: timestampSchema,
});
export type Album = z.infer<typeof albumSchema>;

export const albumCreateSchema = z.strictObject({
	title: albumFields.title,
	/** 省略时由服务端生成。 */
	slug: albumFields.slug.optional(),
	description: albumFields.description.optional(),
	period: albumFields.period.optional(),
	place: albumFields.place.optional(),
	cover: albumFields.cover.optional(),
	photos: albumFields.photos.optional(),
});
export type AlbumCreate = z.infer<typeof albumCreateSchema>;

export const albumPatchSchema = z.strictObject(albumFields).partial();
export const albumUpdateSchema = albumPatchSchema.extend(contentPreconditionSchema.shape);
export type AlbumUpdate = z.infer<typeof albumUpdateSchema>;

/** 作品：做过的项目，用于前台的作品页。 */
const projectFields = {
	name: z.string().trim().min(1).max(60),
	summary: z.string().trim().max(200),
	/** 主页或演示地址。 */
	url: z.url().nullable(),
	/** 源码仓库地址。 */
	repo: z.url().nullable(),
	cover: mediaRefSchema.nullable(),
	tags: tagsSchema(6),
	/** active：还在做；paused：搁置；archived：已收尾。 */
	state: z.enum(['active', 'paused', 'archived']),
	/** 开始的年份。 */
	year: z.number().int().min(1970).max(2100).nullable(),
	/** 升序排列。 */
	sort: z.number().int(),
};

export const projectSchema = z.strictObject({
	id: idSchema,
	version: contentVersionSchema,
	...projectFields,
});
export type Project = z.infer<typeof projectSchema>;
export const projectInputSchema = z.strictObject(projectFields);
export type ProjectInput = z.infer<typeof projectInputSchema>;
export const projectUpdateSchema = projectInputSchema.extend(contentPreconditionSchema.shape);
export type ProjectUpdate = z.infer<typeof projectUpdateSchema>;

const friendFields = {
	name: z.string().trim().min(1).max(40),
	url: z.url(),
	avatarUrl: z.url().nullable(),
	description: z.string().trim().max(120),
	/** 升序排列。 */
	sort: z.number().int(),
};

export const friendSchema = z.strictObject({
	id: idSchema,
	version: contentVersionSchema,
	...friendFields,
});
export type Friend = z.infer<typeof friendSchema>;
export const friendInputSchema = z.strictObject(friendFields);
export type FriendInput = z.infer<typeof friendInputSchema>;
export const friendUpdateSchema = friendInputSchema.extend(contentPreconditionSchema.shape);
export type FriendUpdate = z.infer<typeof friendUpdateSchema>;

/** 前台固定路由占用的路径段，独立页面的地址不能与它们重名。 */
export const reservedPageSlugs = [
	'posts',
	'life',
	'tech',
	'notes',
	'albums',
	'projects',
	'tags',
	'series',
	'archive',
	'friends',
	'guestbook',
	'search',
	'feed',
	'og',
	'media',
	'fonts',
	'pagefind',
	'api',
	'admin',
	'index',
	'404',
] as const;

export const pageSlugSchema = slugSchema.refine(
	(slug) => !(reservedPageSlugs as readonly string[]).includes(slug),
	'这个地址已被站点的固定页面占用',
);

/** 独立页面：关于、此刻、装备清单这类不随时间线走的页面，地址是 `/<slug>/`。 */
const pageFields = {
	slug: pageSlugSchema,
	title: z.string().trim().min(1).max(60),
	body: z.string().max(100_000),
	/** 是否出现在前台导航里。 */
	showInNav: z.boolean(),
	/** 升序排列。 */
	sort: z.number().int(),
};
export const pageSchema = z.strictObject({
	id: idSchema,
	version: contentVersionSchema,
	...pageFields,
	createdAt: timestampSchema,
	updatedAt: timestampSchema,
});
export type Page = z.infer<typeof pageSchema>;
export const pageInputSchema = z.strictObject(pageFields);
export type PageInput = z.infer<typeof pageInputSchema>;
export const pageUpdateSchema = pageInputSchema.extend(contentPreconditionSchema.shape);
export type PageUpdate = z.infer<typeof pageUpdateSchema>;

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
	commentsEnabled: z.boolean(),
	guestbookEnabled: z.boolean(),
	title: z.string().trim().min(1).max(40),
	subtitle: z.string().trim().max(80),
	/** 首页的 meta description，也是分享卡片的默认文案。 */
	description: z.string().trim().max(200),
	/** 前台显示日期所用的时区，IANA 名称，例如 Asia/Shanghai。 */
	timezone: z.string().max(64).refine(isTimeZone, '不是有效的时区名称'),
	author: z.strictObject({
		name: z.string().trim().min(1).max(40),
		bio: z.string().trim().max(200),
		avatar: mediaRefSchema.nullable(),
		links: z
			.array(z.strictObject({ label: z.string().trim().min(1).max(24), url: z.url() }))
			.max(8),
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

/** 部署设置含钩子地址，只在管理接口里出现，不进导出快照。 */
export const deploySettingsSchema = z.strictObject({
	/** 前台托管平台的构建钩子；为空时发布不触发重建。 */
	hookUrl: z.url().nullable(),
	/** 公开内容变化后自动触发。 */
	autoDeploy: z.boolean(),
});
export type DeploySettings = z.infer<typeof deploySettingsSchema>;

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
	'note.create',
	'note.update',
	'note.publish',
	'note.unpublish',
	'note.delete',
	'album.create',
	'album.update',
	'album.publish',
	'album.unpublish',
	'album.delete',
	'project.create',
	'project.update',
	'project.delete',
	'friend.create',
	'friend.update',
	'friend.delete',
	'page.create',
	'page.update',
	'page.delete',
	'media.upload',
	'media.delete',
	'tag.rename',
	'tag.delete',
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
