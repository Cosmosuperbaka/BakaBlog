import type { TokenScope } from './entities.ts';

/**
 * 访问要求：
 * - public：不需要身份。
 * - session：只有管理界面的登录会话可用，令牌一律拒绝。
 * - 其余是令牌权限范围；登录会话对它们全部放行。
 */
export type RouteAccess = 'public' | 'session' | TokenScope;

export interface RouteDef {
	method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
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
 * 成功响应：新建返回 201 与新实体，删除返回 204 且无响应体，其余返回 200。
 */
export const routes = {
	login: route('POST', '/api/auth/login', 'public'),
	logout: route('POST', '/api/auth/logout', 'session'),
	session: route('GET', '/api/auth/session', 'public'),

	postList: route('GET', '/api/posts', 'content:read'),
	postCreate: route('POST', '/api/posts', 'content:write'),
	postGet: route('GET', '/api/posts/:id', 'content:read'),
	postUpdate: route('PATCH', '/api/posts/:id', 'content:write'),
	postDelete: route('DELETE', '/api/posts/:id', 'content:write'),
	postPublish: route('POST', '/api/posts/:id/publish', 'content:publish'),
	postUnpublish: route('POST', '/api/posts/:id/unpublish', 'content:publish'),
	postRevisionList: route('GET', '/api/posts/:id/revisions', 'content:read'),
	postRevisionRestore: route(
		'POST',
		'/api/posts/:id/revisions/:revisionId/restore',
		'content:write',
	),

	noteList: route('GET', '/api/notes', 'content:read'),
	/** 以 published 状态新建时还要求 content:publish。 */
	noteCreate: route('POST', '/api/notes', 'content:write'),
	noteUpdate: route('PATCH', '/api/notes/:id', 'content:write'),
	noteDelete: route('DELETE', '/api/notes/:id', 'content:write'),
	notePublish: route('POST', '/api/notes/:id/publish', 'content:publish'),
	noteUnpublish: route('POST', '/api/notes/:id/unpublish', 'content:publish'),

	tagList: route('GET', '/api/tags', 'content:read'),

	mediaList: route('GET', '/api/media', 'content:read'),
	/** multipart/form-data，文件字段名为 file。 */
	mediaUpload: route('POST', '/api/media', 'media:write'),
	mediaDelete: route('DELETE', '/api/media/:id', 'media:write'),
	/** 媒体文件本体；ID 不可猜测，所以不设身份要求。 */
	mediaFile: route('GET', '/media/:id/:filename', 'public'),

	friendList: route('GET', '/api/friends', 'content:read'),
	friendCreate: route('POST', '/api/friends', 'content:write'),
	friendUpdate: route('PUT', '/api/friends/:id', 'content:write'),
	friendDelete: route('DELETE', '/api/friends/:id', 'content:write'),

	pageGet: route('GET', '/api/pages/:key', 'content:read'),
	pageUpdate: route('PUT', '/api/pages/:key', 'content:write'),

	siteSettingsGet: route('GET', '/api/settings/site', 'content:read'),
	siteSettingsUpdate: route('PUT', '/api/settings/site', 'session'),
	deploySettingsGet: route('GET', '/api/settings/deploy', 'session'),
	deploySettingsUpdate: route('PUT', '/api/settings/deploy', 'session'),

	tokenList: route('GET', '/api/tokens', 'session'),
	tokenCreate: route('POST', '/api/tokens', 'session'),
	tokenDelete: route('DELETE', '/api/tokens/:id', 'session'),

	deployList: route('GET', '/api/deploys', 'site:deploy'),
	deployTrigger: route('POST', '/api/deploys', 'site:deploy'),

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
