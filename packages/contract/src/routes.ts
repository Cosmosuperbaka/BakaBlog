import type { TokenScope } from './entities.ts';

/**
 * 访问要求：
 * - public：不需要身份。
 * - session：只有管理界面的登录会话可用，令牌一律拒绝。
 * - 其余是令牌权限范围；登录会话对它们全部放行。
 *
 * 令牌的两条界线：
 * - 不可恢复的删除只给登录会话。文章移入回收站可以恢复，所以令牌能做。
 * - 改动读者看得到的内容要有 content:publish。页面、作品、友链与标签改名没有草稿状态，写入一律要它；
 *   文章、短记与相册的写入只要 content:write，但对象不是草稿时（已发布，或文章已定时发布；含把文章移入回收站）
 *   服务端还要求 content:publish：定时中的文章到点就会公开，改它等于改读者将要看到的内容。
 *   留言的批准与站主回复由 comments:write 单独授权。
 */
export type RouteAccess = 'public' | 'session' | TokenScope;

export interface RouteDef {
	method: 'OPTIONS' | 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
	path: string;
	access: RouteAccess;
}

const route = (method: RouteDef['method'], path: string, access: RouteAccess): RouteDef => ({
	method,
	path,
	access,
});

/**
 * HTTP 接口的唯一清单；服务端按它注册并鉴权，管理界面与前台按它发请求。
 * 成功响应：新建返回 201 与新实体，删除通常返回 204，留言删除返回 200 与实际删除数量。
 */
export const routes = {
	commentSubmit: route('POST', '/api/public/comments', 'public'),
	commentPreflight: route('OPTIONS', '/api/public/comments', 'public'),
	commentList: route('GET', '/api/comments', 'comments:read'),
	commentPendingCount: route('GET', '/api/comments/pending-count', 'comments:read'),
	commentStatus: route('PATCH', '/api/comments/:id', 'comments:write'),
	commentDelete: route('DELETE', '/api/comments/:id', 'session'),
	commentReply: route('POST', '/api/comments/:id/reply', 'comments:write'),
	commentSourceSpam: route('POST', '/api/comments/:id/spam-source', 'comments:write'),
	commentBatchStatus: route('POST', '/api/comments/batch-status', 'comments:write'),
	commentBatchDelete: route('POST', '/api/comments/batch-delete', 'session'),

	login: route('POST', '/api/auth/login', 'public'),
	logout: route('POST', '/api/auth/logout', 'session'),
	session: route('GET', '/api/auth/session', 'public'),

	postList: route('GET', '/api/posts', 'content:read'),
	postCreate: route('POST', '/api/posts', 'content:write'),
	postGet: route('GET', '/api/posts/:id', 'content:read'),
	postUpdate: route('PATCH', '/api/posts/:id', 'content:write'),
	/** 移入回收站，不是永久删除；已发布的文章会同时从前台撤下。 */
	postDelete: route('DELETE', '/api/posts/:id', 'content:write'),
	postPublish: route('POST', '/api/posts/:id/publish', 'content:publish'),
	/** 撤回已发布的文章，或取消定时，都回到草稿。 */
	postUnpublish: route('POST', '/api/posts/:id/unpublish', 'content:publish'),
	postSchedule: route('POST', '/api/posts/:id/schedule', 'content:publish'),
	/** 发布前检查，返回问题清单与字数统计。 */
	postCheck: route('GET', '/api/posts/:id/check', 'content:read'),
	/** 历史版本列表，不带正文。 */
	postRevisionList: route('GET', '/api/posts/:id/revisions', 'content:read'),
	postRevisionGet: route('GET', '/api/posts/:id/revisions/:revisionId', 'content:read'),
	postRevisionRestore: route(
		'POST',
		'/api/posts/:id/revisions/:revisionId/restore',
		'content:write',
	),

	/** 回收站里的文章保留 30 天，到期由服务端清除。 */
	trashPostList: route('GET', '/api/trash/posts', 'content:read'),
	/** 恢复为草稿。 */
	trashPostRestore: route('POST', '/api/trash/posts/:id/restore', 'content:write'),
	/** 永久删除，连同历史版本。 */
	trashPostPurge: route('DELETE', '/api/trash/posts/:id', 'session'),

	noteList: route('GET', '/api/notes', 'content:read'),
	/** 以 published 状态新建时还要求 content:publish。 */
	noteCreate: route('POST', '/api/notes', 'content:write'),
	noteGet: route('GET', '/api/notes/:id', 'content:read'),
	noteUpdate: route('PATCH', '/api/notes/:id', 'content:write'),
	noteDelete: route('DELETE', '/api/notes/:id', 'session'),
	notePublish: route('POST', '/api/notes/:id/publish', 'content:publish'),
	noteUnpublish: route('POST', '/api/notes/:id/unpublish', 'content:publish'),

	albumList: route('GET', '/api/albums', 'content:read'),
	albumCreate: route('POST', '/api/albums', 'content:write'),
	albumGet: route('GET', '/api/albums/:id', 'content:read'),
	albumUpdate: route('PATCH', '/api/albums/:id', 'content:write'),
	albumDelete: route('DELETE', '/api/albums/:id', 'session'),
	albumPublish: route('POST', '/api/albums/:id/publish', 'content:publish'),
	albumUnpublish: route('POST', '/api/albums/:id/unpublish', 'content:publish'),

	projectList: route('GET', '/api/projects', 'content:read'),
	projectCreate: route('POST', '/api/projects', 'content:publish'),
	projectUpdate: route('PUT', '/api/projects/:id', 'content:publish'),
	projectDelete: route('DELETE', '/api/projects/:id', 'session'),

	tagList: route('GET', '/api/tags', 'content:read'),
	tagDelete: route('POST', '/api/tags/delete', 'session'),
	tagRename: route('POST', '/api/tags/rename', 'content:publish'),

	mediaList: route('GET', '/api/media', 'content:read'),
	/** multipart/form-data，文件字段名为 file。 */
	mediaUpload: route('POST', '/api/media', 'media:write'),
	/** 仍被内容引用的媒体不能删除，返回 conflict。 */
	mediaDelete: route('DELETE', '/api/media/:id', 'session'),
	mediaUsage: route('GET', '/api/media/:id/usage', 'content:read'),
	/** 媒体文件本体；ID 不可猜测，所以不设身份要求。 */
	mediaFile: route('GET', '/media/:id/:filename', 'public'),

	friendList: route('GET', '/api/friends', 'content:read'),
	friendCreate: route('POST', '/api/friends', 'content:publish'),
	friendUpdate: route('PUT', '/api/friends/:id', 'content:publish'),
	friendDelete: route('DELETE', '/api/friends/:id', 'session'),

	pageList: route('GET', '/api/pages', 'content:read'),
	pageCreate: route('POST', '/api/pages', 'content:publish'),
	pageGet: route('GET', '/api/pages/:id', 'content:read'),
	pageUpdate: route('PUT', '/api/pages/:id', 'content:publish'),
	pageDelete: route('DELETE', '/api/pages/:id', 'session'),

	siteSettingsGet: route('GET', '/api/settings/site', 'content:read'),
	siteSettingsUpdate: route('PUT', '/api/settings/site', 'session'),
	deploySettingsGet: route('GET', '/api/settings/deploy', 'session'),
	deploySettingsUpdate: route('PUT', '/api/settings/deploy', 'session'),

	/** 给 Agent 的写作说明；只有站长能改其中的约定。 */
	writingGuideGet: route('GET', '/api/guide', 'content:read'),
	writingGuideUpdate: route('PUT', '/api/guide', 'session'),

	tokenList: route('GET', '/api/tokens', 'session'),
	tokenCreate: route('POST', '/api/tokens', 'session'),
	tokenDelete: route('DELETE', '/api/tokens/:id', 'session'),

	deployList: route('GET', '/api/deploys', 'site:deploy'),
	deployTrigger: route('POST', '/api/deploys', 'site:deploy'),

	activityList: route('GET', '/api/activity', 'session'),
	/** 整站备份：一个 zip，含全部内容（JSON 与逐篇 Markdown）和媒体文件。 */
	backupDownload: route('GET', '/api/backup', 'session'),

	stats: route('GET', '/api/stats', 'content:read'),
	exportSnapshot: route('GET', '/api/export', 'content:read'),
} as const satisfies Record<string, RouteDef>;

export type RouteName = keyof typeof routes;

/** MCP 端点（Streamable HTTP），只接受令牌；每个工具各自声明所需的权限范围。 */
export const MCP_PATH = '/mcp';

/** 把 `:param` 占位符替换成实际值，生成请求路径。 */
export function buildPath(name: RouteName, params: Record<string, string> = {}): string {
	return routes[name].path.replace(/:([A-Za-z]+)/g, (_, key: string) => {
		const value = params[key];
		if (value === undefined) throw new Error(`路由 ${name} 缺少参数 ${key}`);
		return encodeURIComponent(value);
	});
}
