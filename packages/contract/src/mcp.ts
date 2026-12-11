import { z } from 'zod';
import { noteListQuerySchema, postListQuerySchema } from './api.ts';
import {
	idSchema,
	mediaMimeSchema,
	noteCreateSchema,
	postCreateSchema,
	postUpdateSchema,
	slugSchema,
	type TokenScope,
} from './entities.ts';

export interface McpToolDef<Input extends z.ZodType = z.ZodType> {
	/** 调用所需的令牌权限范围；令牌没有的工具不出现在工具列表里。 */
	scope: TokenScope;
	/** 给 Agent 看的用途说明。 */
	description: string;
	input: Input;
}

const tool = <Input extends z.ZodType>(
	scope: TokenScope,
	description: string,
	input: Input,
): McpToolDef<Input> => ({
	scope,
	description,
	input,
});

const postRef = z.strictObject({ id: idSchema });

/** 上传图片的输入；MCP 走 JSON，所以文件内容用 base64，不接受让服务端代为抓取的地址。 */
export const mcpUploadMediaSchema = z.strictObject({
	filename: z.string().min(1).max(160),
	mime: mediaMimeSchema,
	dataBase64: z.string().min(1),
});

/**
 * MCP 工具的唯一清单。服务端按它注册工具并鉴权，管理界面按它说明每个权限范围能做什么。
 * 输出一律是对应 HTTP 接口的响应实体。
 */
export const mcpTools = {
	get_site: tool(
		'content:read',
		'读取站点标题、作者信息与内容统计，以及前台是否还有未同步的变更。',
		z.strictObject({}),
	),
	list_posts: tool(
		'content:read',
		'列出文章（不含正文），可按栏目、状态、标签筛选或按关键词搜索。',
		postListQuerySchema,
	),
	get_post: tool(
		'content:read',
		'按 ID 或 slug 读取一篇文章的全部字段与正文。',
		z.union([postRef, z.strictObject({ slug: slugSchema })]),
	),
	list_tags: tool(
		'content:read',
		'列出已有标签及使用次数；写新文章前先看，尽量复用已有标签。',
		z.strictObject({}),
	),
	create_post: tool(
		'content:write',
		'新建一篇草稿。channel 取 life（生活向）或 tech（技术向）。slug 用小写英文、数字与连字符，中文标题请自己起一个有意义的英文 slug。正文是 Markdown，图片先用 upload_media 上传，再在正文里写返回的 path。新建后是草稿，发布要另外调用 publish_post。',
		postCreateSchema,
	),
	update_post: tool(
		'content:write',
		'修改一篇文章，只传要改的字段。对已发布的文章修改会在下次部署后出现在前台。',
		z.strictObject({ id: idSchema, patch: postUpdateSchema }),
	),
	list_post_revisions: tool('content:read', '列出一篇文章的历史版本。', postRef),
	publish_post: tool(
		'content:publish',
		'发布一篇草稿。发布后若开启了自动部署，前台会随之重建。',
		postRef,
	),
	unpublish_post: tool('content:publish', '把一篇已发布的文章撤回为草稿。', postRef),
	list_notes: tool('content:read', '列出短记。', noteListQuerySchema),
	create_note: tool(
		'content:write',
		'新建一条短记（不带标题的生活片段，文字加最多九张图）。默认直接发布，此时还需要 content:publish；传 status 为 draft 则存为草稿。',
		noteCreateSchema,
	),
	upload_media: tool(
		'media:write',
		'上传一张图片，返回媒体记录。记录里的 path 可直接写进 Markdown 正文，id 可用作封面或短记图片的 mediaId。',
		mcpUploadMediaSchema,
	),
	list_deploys: tool('site:deploy', '列出最近的部署记录。', z.strictObject({})),
	trigger_deploy: tool(
		'site:deploy',
		'触发前台重建，让已发布的变更上线。已开启自动部署时通常不需要手动调用。',
		z.strictObject({}),
	),
} as const satisfies Record<string, McpToolDef>;

export type McpToolName = keyof typeof mcpTools;
