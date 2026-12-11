import * as k from '@bakablog/contract';
import type { z } from 'zod';
import { session } from './state.svelte.ts';

export class ApiError extends Error {
	readonly code: k.ErrorCode | 'network';
	readonly fields: Record<string, string>;
	constructor(code: k.ErrorCode | 'network', message: string, fields: Record<string, string> = {}) {
		super(message);
		this.code = code;
		this.fields = fields;
	}
}

interface Options {
	params?: Record<string, string>;
	query?: Record<string, string | number | undefined>;
	json?: unknown;
	form?: FormData;
}

async function send(name: k.RouteName, options: Options): Promise<Response> {
	const { method } = k.routes[name];
	const url = new URL(k.buildPath(name, options.params), location.origin);
	for (const [key, value] of Object.entries(options.query ?? {}))
		if (value !== undefined && value !== '') url.searchParams.set(key, String(value));
	const init: RequestInit = { method, credentials: 'same-origin' };
	if (options.json !== undefined) {
		init.headers = { 'Content-Type': 'application/json' };
		init.body = JSON.stringify(options.json);
	} else if (options.form) init.body = options.form;

	let response: Response;
	try {
		response = await fetch(url, init);
	} catch {
		throw new ApiError('network', '连不上服务端，检查网络后再试。');
	}
	if (response.ok) return response;

	const parsed = k.errorResponseSchema.safeParse(await response.json().catch(() => null));
	const error = parsed.success
		? new ApiError(parsed.data.error.code, parsed.data.error.message, parsed.data.error.fields)
		: new ApiError('internal', `服务端返回了 ${response.status}。`);
	// 会话过期时回到登录页；登录接口自己的失败由登录页处理。
	if (error.code === 'unauthenticated' && name !== 'login') session.authenticated = false;
	throw error;
}

async function call<S extends z.ZodType>(
	name: k.RouteName,
	schema: S,
	options: Options = {},
): Promise<z.output<S>> {
	const response = await send(name, options);
	return schema.parse(await response.json());
}

const id = (value: string) => ({ params: { id: value } });

export const api = {
	session: () => call('session', k.sessionResponseSchema),
	login: (password: string) => call('login', k.sessionResponseSchema, { json: { password } }),
	logout: () => call('logout', k.sessionResponseSchema),

	stats: () => call('stats', k.statsResponseSchema),

	posts: (query: Partial<k.PostListQuery>) => call('postList', k.postListResponseSchema, { query }),
	post: (postId: string) => call('postGet', k.postSchema, id(postId)),
	createPost: (input: k.PostCreate) => call('postCreate', k.postSchema, { json: input }),
	updatePost: (postId: string, patch: k.PostUpdate) =>
		call('postUpdate', k.postSchema, { ...id(postId), json: patch }),
	deletePost: (postId: string) => send('postDelete', id(postId)),
	publishPost: (postId: string) => call('postPublish', k.postSchema, id(postId)),
	unpublishPost: (postId: string) => call('postUnpublish', k.postSchema, id(postId)),
	revisions: (postId: string) =>
		call('postRevisionList', k.postRevisionListResponseSchema, id(postId)),
	restoreRevision: (postId: string, revisionId: string) =>
		call('postRevisionRestore', k.postSchema, { params: { id: postId, revisionId } }),
	tags: () => call('tagList', k.tagListResponseSchema),

	notes: (query: { limit?: number; offset?: number; status?: k.PublishStatus }) =>
		call('noteList', k.noteListResponseSchema, { query }),
	createNote: (input: k.NoteCreate) => call('noteCreate', k.noteSchema, { json: input }),
	updateNote: (noteId: string, patch: k.NoteUpdate) =>
		call('noteUpdate', k.noteSchema, { ...id(noteId), json: patch }),
	deleteNote: (noteId: string) => send('noteDelete', id(noteId)),
	publishNote: (noteId: string) => call('notePublish', k.noteSchema, id(noteId)),
	unpublishNote: (noteId: string) => call('noteUnpublish', k.noteSchema, id(noteId)),

	media: (query: { limit?: number; offset?: number }) =>
		call('mediaList', k.mediaListResponseSchema, { query }),
	uploadMedia: (file: File) => {
		const form = new FormData();
		form.set('file', file);
		return call('mediaUpload', k.mediaSchema, { form });
	},
	deleteMedia: (mediaId: string) => send('mediaDelete', id(mediaId)),

	friends: () => call('friendList', k.friendListResponseSchema),
	createFriend: (input: k.FriendInput) => call('friendCreate', k.friendSchema, { json: input }),
	updateFriend: (friendId: string, input: k.FriendInput) =>
		call('friendUpdate', k.friendSchema, { ...id(friendId), json: input }),
	deleteFriend: (friendId: string) => send('friendDelete', id(friendId)),

	page: (key: k.PageKey) => call('pageGet', k.pageSchema, { params: { key } }),
	updatePage: (key: k.PageKey, input: k.PageInput) =>
		call('pageUpdate', k.pageSchema, { params: { key }, json: input }),

	site: () => call('siteSettingsGet', k.siteSettingsSchema),
	updateSite: (input: k.SiteSettings) =>
		call('siteSettingsUpdate', k.siteSettingsSchema, { json: input }),

	deploySettings: () => call('deploySettingsGet', k.deploySettingsSchema),
	updateDeploySettings: (input: k.DeploySettings) =>
		call('deploySettingsUpdate', k.deploySettingsSchema, { json: input }),
	deploys: () => call('deployList', k.deployListResponseSchema),
	deploy: () => call('deployTrigger', k.deployRecordSchema),

	tokens: () => call('tokenList', k.apiTokenListResponseSchema),
	createToken: (input: k.ApiTokenCreate) =>
		call('tokenCreate', k.apiTokenCreatedSchema, { json: input }),
	deleteToken: (tokenId: string) => send('tokenDelete', id(tokenId)),
};

/** 把任意异常变成一句能给人看的话。 */
export function describe(error: unknown): string {
	if (error instanceof ApiError) {
		const detail = Object.entries(error.fields)
			.map(([field, problem]) => `${field}：${problem}`)
			.join('；');
		return detail ? `${error.message}（${detail}）` : error.message;
	}
	console.error(error);
	return '出了点意外，刷新页面后再试。';
}
