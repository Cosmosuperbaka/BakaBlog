import * as contract from '@bakablog/contract';
import { type Context, Hono } from 'hono';
import { routePath } from 'hono/route';
import { z } from 'zod';
import { authentication, type Identity, requireAccess } from './auth.ts';
import { readBytes } from './body.ts';
import { content } from './content.ts';
import { documents, initialize } from './db.ts';
import { deployments } from './deploy.ts';
import type { Dependencies } from './deps.ts';
import {
	ApiError,
	invalid,
	missing,
	parseInput,
	problemBody,
	report,
	statusCodes,
} from './errors.ts';
import { mcpEndpoint } from './mcp.ts';
import { mediaFiles } from './media.ts';
import { adminFiles } from './static.ts';

export type { Dependencies } from './deps.ts';

interface Call {
	c: Context;
	identity: Identity;
	id: string;
	author: string;
}
type Decoder<T> = (c: Context) => T | Promise<T>;
const noQuery = z.strictObject({});

function query<S extends z.ZodType>(schema: S, c: Context): z.output<S> {
	const values: Record<string, string> = Object.create(null);
	for (const [key, value] of new URL(c.req.url).searchParams) {
		if (Object.hasOwn(values, key)) invalid(key, '查询参数不能重复');
		values[key] = value;
	}
	return parseInput(schema, values);
}

function body<S extends z.ZodType>(schema: S): Decoder<z.output<S>> {
	return async (c) => {
		if (c.req.header('Content-Type')?.split(';')[0]?.trim().toLowerCase() !== 'application/json')
			invalid('$', '需要 JSON 请求体');
		// 允许契约最大正文按 JSON 的六字节转义形式传输。
		const bytes = await readBytes(c, 3 * 1024 * 1024);
		let value: unknown;
		try {
			value = JSON.parse(bytes.toString('utf8'));
		} catch {
			return invalid('$', '请求体不是有效的 JSON');
		}
		return parseInput(schema, value);
	};
}
async function empty(c: Context) {
	if (c.req.raw.body && (await readBytes(c, 3 * 1024 * 1024)).length)
		invalid('$', '此操作不接受请求体');
}
function paging<S extends z.ZodType>(schema: S): Decoder<z.output<S>> {
	return (c) => query(schema, c);
}

export function createApp(deps: Dependencies) {
	initialize(deps);
	const store = documents(deps.db);
	const auth = authentication(deps);
	const cms = content(deps, store);
	const media = mediaFiles(deps, store);
	const deploy = deployments(deps, store);
	const app = new Hono();

	function endpoint<T>(
		decode: Decoder<T>,
		response: z.ZodType | null,
		action: (input: T, call: Call) => unknown,
		status: 200 | 201 = 200,
	) {
		return async (call: Call) => {
			const input = await decode(call.c);
			// 所有同步业务读写以及输出校验在同一个事务内完成。
			return deploy.run(
				call.author,
				() => {
					const result = action(input, call);
					return response ? call.c.json(response.parse(result), status) : call.c.body(null, 204);
				},
				call.c.req.method !== 'GET',
			);
		};
	}
	const key = (c: Context) =>
		parseInput(z.strictObject({ key: contract.pageKeySchema }), { key: c.req.param('key') }).key;
	const handlers = {
		login: async ({ c }: Call) => {
			const { password } = await body(contract.loginRequestSchema)(c);
			return c.json(contract.sessionResponseSchema.parse(await auth.login(c, password)));
		},
		logout: endpoint(empty, contract.sessionResponseSchema, (_, { c, identity }) =>
			auth.logout(c, identity),
		),
		session: endpoint(empty, contract.sessionResponseSchema, (_, { c }) => ({
			authenticated: auth.session(c).kind === 'session',
		})),
		postList: endpoint(paging(contract.postListQuerySchema), contract.postListResponseSchema, (q) =>
			cms.listPosts(q),
		),
		postCreate: endpoint(
			body(contract.postCreateSchema),
			contract.postSchema,
			(input, { author }) => cms.createPost(input, author),
			201,
		),
		postGet: endpoint(empty, contract.postSchema, (_, { id }) => store.posts.get(id)),
		postUpdate: endpoint(
			body(contract.postUpdateSchema),
			contract.postSchema,
			(input, { id, author }) => cms.updatePost(id, input, author),
		),
		postDelete: endpoint(empty, null, (_, { id }) => cms.deletePost(id)),
		postPublish: endpoint(empty, contract.postSchema, (_, { id }) =>
			cms.publishPost(id, 'published'),
		),
		postUnpublish: endpoint(empty, contract.postSchema, (_, { id }) =>
			cms.publishPost(id, 'draft'),
		),
		postRevisionList: endpoint(empty, contract.postRevisionListResponseSchema, (_, { id }) =>
			cms.listRevisions(id),
		),
		postRevisionRestore: endpoint(empty, contract.postSchema, (_, { c, id, author }) =>
			cms.restore(id, c.req.param('revisionId') as string, author),
		),
		noteList: endpoint(paging(contract.noteListQuerySchema), contract.noteListResponseSchema, (q) =>
			cms.listNotes(q),
		),
		noteCreate: endpoint(
			body(contract.noteCreateSchema),
			contract.noteSchema,
			(input, { identity }) => cms.createNote(input, identity),
			201,
		),
		noteUpdate: endpoint(body(contract.noteUpdateSchema), contract.noteSchema, (input, { id }) =>
			cms.updateNote(id, input),
		),
		noteDelete: endpoint(empty, null, (_, { id }) => cms.deleteNote(id)),
		notePublish: endpoint(empty, contract.noteSchema, (_, { id }) =>
			cms.publishNote(id, 'published'),
		),
		noteUnpublish: endpoint(empty, contract.noteSchema, (_, { id }) =>
			cms.publishNote(id, 'draft'),
		),
		tagList: endpoint(empty, contract.tagListResponseSchema, () => cms.tags()),
		mediaList: endpoint(
			paging(contract.mediaListQuerySchema),
			contract.mediaListResponseSchema,
			(q) => ({
				items: store.media.list('ORDER BY rowid DESC LIMIT ? OFFSET ?', q.limit, q.offset),
				total: store.media.count(),
			}),
		),
		mediaUpload: async ({ c }: Call) =>
			c.json(contract.mediaSchema.parse(await media.upload(c)), 201),
		mediaDelete: async ({ c, id }: Call) => {
			await empty(c);
			media.remove(id);
			return c.body(null, 204);
		},
		mediaFile: ({ c, id }: Call) =>
			media.file(id, c.req.param('filename') as string, c.req.method === 'HEAD'),
		friendList: endpoint(empty, contract.friendListResponseSchema, () => cms.friends()),
		friendCreate: endpoint(
			body(contract.friendInputSchema),
			contract.friendSchema,
			(input) => cms.createFriend(input),
			201,
		),
		friendUpdate: endpoint(
			body(contract.friendInputSchema),
			contract.friendSchema,
			(input, { id }) => cms.updateFriend(id, input),
		),
		friendDelete: endpoint(empty, null, (_, { id }) => cms.deleteFriend(id)),
		pageGet: endpoint(empty, contract.pageSchema, (_, { c }) => store.pages.get(key(c))),
		pageUpdate: endpoint(body(contract.pageInputSchema), contract.pageSchema, (input, { c }) =>
			cms.updatePage(key(c), input),
		),
		siteSettingsGet: endpoint(empty, contract.siteSettingsSchema, () => store.settings.get('site')),
		siteSettingsUpdate: endpoint(
			body(contract.siteSettingsSchema),
			contract.siteSettingsSchema,
			(input) => cms.updateSite(input),
		),
		tokenList: endpoint(empty, contract.apiTokenListResponseSchema, () => auth.listTokens()),
		tokenCreate: endpoint(
			body(contract.apiTokenCreateSchema),
			contract.apiTokenCreatedSchema,
			(input) => auth.createToken(input),
			201,
		),
		tokenDelete: endpoint(empty, null, (_, { id }) => auth.deleteToken(id)),
		stats: endpoint(empty, contract.statsResponseSchema, () => cms.stats()),
		exportSnapshot: endpoint(empty, contract.exportSnapshotSchema, () => cms.snapshot()),
		deploySettingsGet: endpoint(empty, contract.deploySettingsSchema, () => deploy.settings()),
		deploySettingsUpdate: endpoint(
			body(contract.deploySettingsSchema),
			contract.deploySettingsSchema,
			(input) => deploy.update(input),
		),
		deployList: endpoint(empty, contract.deployListResponseSchema, deploy.list),
		deployTrigger: async ({ c, author }: Call) => {
			await empty(c);
			return c.json(contract.deployRecordSchema.parse(await deploy.trigger(author, 'manual')));
		},
	} satisfies Record<contract.RouteName, (call: Call) => Response | Promise<Response>>;

	for (const name of Object.keys(handlers) as Array<keyof typeof handlers>) {
		const { method, path, access } = contract.routes[name];
		app.on(method, path, async (c) => {
			if (name !== 'mediaFile') c.header('Cache-Control', 'no-store');
			const identity: Identity = access === 'public' ? { kind: 'guest' } : auth.identity(c);
			requireAccess(identity, access);
			if (name === 'login' || (method !== 'GET' && identity.kind === 'session'))
				auth.verifyOrigin(c);
			if (name !== 'postList' && name !== 'noteList' && name !== 'mediaList') query(noQuery, c);
			const params: Record<string, string> = c.req.param();
			for (const field of ['id', 'revisionId'])
				if (params[field] !== undefined)
					parseInput(z.strictObject({ [field]: contract.idSchema }), { [field]: params[field] });
			return handlers[name]({
				c,
				identity,
				id: params.id ?? '',
				author: identity.kind === 'guest' ? '' : identity.name,
			});
		});
	}
	app.all(contract.MCP_PATH, mcpEndpoint(deps, auth, store, cms, media, deploy));
	if (deps.config.staticDir) app.get('*', adminFiles(deps.config.staticDir));
	app.notFound(() => missing());
	app.onError((error, c) => {
		if (!(error instanceof ApiError)) report(deps, error, c.req.method, routePath(c));
		const problem = error instanceof ApiError ? error : new ApiError('internal', '服务端处理失败');
		c.header('Cache-Control', 'no-store');
		return c.json(
			contract.errorResponseSchema.parse(problemBody(problem)),
			statusCodes[problem.code],
		);
	});
	return Object.assign(app, { close: deploy.close });
}
