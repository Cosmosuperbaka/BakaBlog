import * as contract from '@bakablog/contract';
import { type Context, Hono } from 'hono';
import { routePath } from 'hono/route';
import { z } from 'zod';
import { authenticated, authentication, type Identity, requireAccess } from './auth.ts';
import { backupDownload, cleanupBackups } from './backup.ts';
import { noQuery, query, readBytes } from './body.ts';
import { clientAddress } from './client-address.ts';
import { content } from './content.ts';
import { documents, initialize, transaction } from './db.ts';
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
import { maintenance } from './maintenance.ts';
import { mcpEndpoint } from './mcp.ts';
import { mediaFiles } from './media.ts';
import { adminFiles } from './static.ts';
import { uploadTickets } from './upload-tickets.ts';
import { visits } from './visits.ts';

export type { Dependencies } from './deps.ts';

interface Call {
	c: Context;
	identity: Identity;
	id: string;
	author: string;
}
type Decoder<T> = (c: Context) => T | Promise<T>;
const utf8 = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true });
function body<S extends z.ZodType>(
	schema: S,
	limit = 3 * 1024 * 1024,
	type = 'application/json',
): Decoder<z.output<S>> {
	const accepted = new RegExp(`^${type}(?:[ \\t]*;[ \\t]*charset=(?:utf-8|"utf-8"))?$`, 'i');
	return async (c) => {
		if (!accepted.test(c.req.header('Content-Type') ?? ''))
			invalid('$', `请求体须是按 ${type} 送的 JSON`);
		// 允许契约最大正文按 JSON 的六字节转义形式传输。
		const bytes = await readBytes(c, limit);
		let value: unknown;
		try {
			value = JSON.parse(utf8.decode(bytes));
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
/** 读者从前台页面提交的几个接口，只收约定的那个前台发来的。 */
const readerPaths: ReadonlySet<string> = new Set(
	(['commentSubmit', 'friendApply', 'visitStart', 'visitProgress'] as const).map(
		(name) => contract.routes[name].path,
	),
);

export function createApp(deps: Dependencies) {
	initialize(deps);
	const store = documents(deps.db);
	const auth = authentication(deps);
	const cms = content(deps, store, (time) => jobs.wake(time));
	const media = mediaFiles(deps, store);
	const tickets = uploadTickets(deps);
	cleanupBackups(deps);
	const deploy = deployments(deps, store);
	const visitors = visits(deps, store, auth, cms);
	const jobs = maintenance(deps, cms, deploy);
	jobs.run();
	/** 后台在域名下的哪段路径里；独占域名时是空的。 */
	const base = new URL(deps.config.url).pathname.replace(/\/$/, '');
	const app = new Hono().basePath(base);
	// 回应要经过代理和 CDN：默认一律不许存，能存的（图片、带散列的静态文件）自己写明。
	app.use(async (c, next) => {
		await next();
		if (!c.res.headers.has('Cache-Control')) c.header('Cache-Control', 'no-store');
	});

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
	const { comments } = cms;
	const accepted = contract.submissionReceivedSchema.parse({ message: '已收到，等待审核' });
	function submission<S extends z.ZodType>(
		envelope: z.ZodType<{ subject?: string | undefined }>,
		schema: S,
		save: (input: z.output<S>, address: string) => void,
	) {
		return async ({ c }: Call) => {
			const input = await body(envelope, 32 * 1024)(c);
			if (!input.subject) {
				const value = parseInput(schema, input);
				const address = clientAddress(c, deps.config.trustedProxyHops ?? 0);
				transaction(deps.db, () => save(value, address));
			}
			return c.json(accepted);
		};
	}
	/** 前台报来的访问：按 text/plain 送的 JSON，记没记都是同一个空回应。 */
	function visit<S extends z.ZodType>(schema: S, save: (input: z.output<S>, call: Call) => void) {
		const decode = body(schema, 4 * 1024, 'text/plain');
		return async (call: Call) => {
			save(await decode(call.c), call);
			return call.c.body(null, 204);
		};
	}
	function preflight({ c }: Call) {
		if (
			c.req.header('Access-Control-Request-Method') !== 'POST' ||
			c.req
				.header('Access-Control-Request-Headers')
				?.split(',')
				.some((h) => h.trim().toLowerCase() !== 'content-type')
		)
			throw new ApiError('forbidden', '只允许 JSON 投稿');
		c.header('Access-Control-Allow-Methods', 'POST');
		c.header('Access-Control-Allow-Headers', 'Content-Type');
		return c.body(null, 204);
	}
	const handlers = {
		commentSubmit: submission(
			contract.commentSubmissionEnvelopeSchema,
			contract.commentSubmitSchema,
			comments.submit,
		),
		commentPreflight: preflight,
		friendApply: submission(
			contract.friendApplyEnvelopeSchema,
			contract.friendApplySchema,
			cms.submitApplication,
		),
		friendApplyPreflight: preflight,
		friendApplicationList: endpoint(empty, contract.friendApplicationListResponseSchema, () => ({
			items: store.applications.list("ORDER BY data->>'createdAt' DESC, rowid DESC"),
		})),
		friendApplicationApprove: endpoint(
			empty,
			contract.friendSchema,
			(_, { id, author }) => cms.approveApplication(id, author),
			201,
		),
		friendApplicationReject: endpoint(empty, null, (_, { id, author }) =>
			cms.rejectApplication(id, author),
		),
		commentList: endpoint(
			paging(contract.commentListQuerySchema),
			contract.commentListResponseSchema,
			(q, { identity }) => comments.list(q, identity.kind === 'session'),
		),
		commentStatus: endpoint(
			body(contract.commentStatusInputSchema),
			null,
			({ status }, { id, author }) => comments.moderate(id, status, author),
		),
		commentDelete: endpoint(empty, contract.commentCountSchema, (_, { id, author }) =>
			comments.remove([id], author),
		),
		commentReply: endpoint(
			body(contract.commentReplySchema),
			contract.adminCommentSchema,
			({ body }, { id, author }) => comments.reply(id, body, author),
			201,
		),
		commentSourceSpam: endpoint(empty, contract.commentCountSchema, (_, { id, author }) =>
			comments.spamSource(id, author),
		),
		commentBatchStatus: endpoint(
			body(contract.commentBatchStatusSchema),
			contract.commentCountSchema,
			({ ids, status }, { author }) => comments.moderateBatch(ids, status, author),
		),
		commentBatchDelete: endpoint(
			body(contract.commentBatchSchema),
			contract.commentCountSchema,
			({ ids }, { author }) => comments.remove(ids, author),
		),
		login: async ({ c }: Call) => {
			const { password } = await body(contract.loginRequestSchema, 4 * 1024)(c);
			return c.json(contract.authResponseSchema.parse(await auth.login(c, password)));
		},
		logout: endpoint(empty, contract.authResponseSchema, (_, { c, identity }) =>
			auth.logout(c, identity),
		),
		session: endpoint(empty, contract.sessionResponseSchema, (_, { c }) => {
			const authenticated = auth.session(c).kind === 'session';
			return { authenticated, readerOrigin: (authenticated && deps.config.readerOrigin) || null };
		}),
		postList: endpoint(paging(contract.postListQuerySchema), contract.postListResponseSchema, (q) =>
			cms.listPosts(q),
		),
		postCreate: endpoint(
			body(contract.postCreateSchema),
			contract.postSchema,
			(input, { identity }) => cms.createPost(input, authenticated(identity)),
			201,
		),
		postGet: endpoint(empty, contract.postSchema, (_, { id }) => cms.getPost(id)),
		postUpdate: endpoint(
			body(contract.postUpdateSchema),
			contract.postSchema,
			(input, { id, identity }) => cms.updatePost(id, input, authenticated(identity)),
		),
		postDelete: endpoint(empty, null, (_, { id, identity }) =>
			cms.deletePost(id, authenticated(identity)),
		),
		postPublish: endpoint(
			body(contract.contentPreconditionSchema),
			contract.postSchema,
			({ expectedVersion }, { id, author }) => cms.publishPost(id, expectedVersion, author),
		),
		postUnpublish: endpoint(empty, contract.postSchema, (_, { id, author }) =>
			cms.unpublishPost(id, author),
		),
		postSlugRelease: endpoint(empty, contract.postSchema, (_, { c, id, author }) =>
			cms.releaseSlug(id, c.req.param('slug') as string, author),
		),
		postSchedule: endpoint(
			body(contract.postScheduleSchema),
			contract.postSchema,
			(input, { id, author }) => cms.schedulePost(id, input, author),
		),
		postCheck: async ({ c, id }: Call) => {
			await empty(c);
			return c.json(contract.postCheckSchema.parse(await cms.checkPost(id)));
		},
		trashPostList: endpoint(
			paging(contract.postListQuerySchema),
			contract.postListResponseSchema,
			(q) => cms.listPosts(q, true),
		),
		trashPostRestore: endpoint(empty, contract.postSchema, (_, { id, author }) =>
			cms.restoreTrash(id, author),
		),
		trashPostPurge: endpoint(empty, null, (_, { id, author }) => cms.purge(id, author)),
		postRevisionList: endpoint(empty, contract.postRevisionListResponseSchema, (_, { id }) =>
			cms.listRevisions(id),
		),
		postRevisionGet: endpoint(empty, contract.postRevisionSchema, (_, { c, id }) =>
			cms.revisionById(id, c.req.param('revisionId') as string),
		),
		postRevisionRestore: endpoint(
			body(contract.contentPreconditionSchema),
			contract.postSchema,
			({ expectedVersion }, { c, id, identity }) =>
				cms.restore(
					id,
					c.req.param('revisionId') as string,
					expectedVersion,
					authenticated(identity),
				),
		),
		tagList: endpoint(empty, contract.tagListResponseSchema, cms.tags),
		mediaList: endpoint(
			paging(contract.mediaListQuerySchema),
			contract.mediaListResponseSchema,
			media.list,
		),
		mediaUsage: endpoint(empty, contract.mediaUsageResponseSchema, (_, { id }) => media.usage(id)),
		mediaUpload: async ({ c, author }: Call) =>
			c.json(contract.mediaSchema.parse(await media.upload(c, author)), 201),
		mediaReceive: async ({ c }: Call) => {
			const author = tickets.holder(c.req.param('ticket') as string);
			return c.json(contract.mediaSchema.parse(await media.upload(c, author)), 201);
		},
		mediaDelete: async ({ c, id, author }: Call) => {
			await empty(c);
			media.remove(id, query(contract.mediaDeleteQuerySchema, c), author);
			return c.body(null, 204);
		},
		mediaFile: ({ c, id }: Call) =>
			media.file(id, c.req.param('filename') as string, c.req.method === 'HEAD'),
		friendList: endpoint(empty, contract.friendListResponseSchema, () => cms.friends()),
		friendCreate: endpoint(
			body(contract.friendInputSchema),
			contract.friendSchema,
			(input, { author }) => cms.createFriend(input, author),
			201,
		),
		friendUpdate: endpoint(
			body(contract.friendUpdateSchema),
			contract.friendSchema,
			(input, { id, author }) => cms.updateFriend(id, input, author),
		),
		friendDelete: endpoint(empty, null, (_, { id, author }) => cms.deleteFriend(id, author)),
		aboutGet: endpoint(empty, contract.aboutSchema, () => store.about.get('about')),
		aboutUpdate: endpoint(
			body(contract.aboutUpdateSchema),
			contract.aboutSchema,
			(input, { author }) => cms.updateAbout(input, author),
		),
		writingGuideGet: endpoint(empty, contract.writingGuideSchema, cms.guide),
		writingGuideUpdate: endpoint(
			body(contract.writingGuideUpdateSchema),
			contract.writingGuideSchema,
			(input, { author }) => cms.updateGuide(input, author),
		),
		activityList: endpoint(
			paging(contract.activityListQuerySchema),
			contract.activityListResponseSchema,
			({ group, q, limit, offset }) => {
				const order = "ORDER BY data->>'createdAt' DESC,rowid DESC";
				if (!group && !q)
					return {
						items: store.activity.list(`${order} LIMIT ? OFFSET ?`, limit, offset),
						total: store.activity.count(),
					};
				// 最多 2200 条，沿用页面的 Unicode 小写与字面子串匹配。
				const needle = q?.toLowerCase();
				const items: contract.Activity[] = [];
				let total = 0;
				for (const item of store.activity.iterate(order)) {
					if (group && contract.activityGroup(item.action) !== group) continue;
					if (
						needle &&
						!`${item.subject} ${item.actor} ${contract.actionLabel[item.action]}`
							.toLowerCase()
							.includes(needle)
					)
						continue;
					if (total++ >= offset && items.length < limit) items.push(item);
				}
				return { items, total };
			},
		),
		backupDownload: async ({ c, author }: Call) => {
			await empty(c);
			return backupDownload(deps, store, author, c.req.method === 'HEAD');
		},
		siteSettingsGet: endpoint(empty, contract.siteSettingsSchema, () => store.settings.get('site')),
		siteSettingsUpdate: endpoint(
			body(contract.siteSettingsUpdateSchema),
			contract.siteSettingsSchema,
			(input, { author }) => cms.updateSite(input, author),
		),
		tokenList: endpoint(empty, contract.apiTokenListResponseSchema, () => auth.listTokens()),
		tokenCreate: endpoint(
			body(contract.apiTokenCreateSchema),
			contract.apiTokenCreatedSchema,
			(input, { author }) => auth.createToken(input, author),
			201,
		),
		tokenDelete: endpoint(empty, null, (_, { id, author }) => auth.deleteToken(id, author)),
		stats: endpoint(empty, contract.statsResponseSchema, () => cms.stats()),
		visitStart: visit(contract.visitStartSchema, (input, { c }) => visitors.start(c, input)),
		visitProgress: visit(contract.visitProgressSchema, (input, { id }) =>
			visitors.progress(id, input),
		),
		visitReport: endpoint(
			paging(contract.visitReportQuerySchema),
			contract.visitReportSchema,
			({ range }) => visitors.report(range),
		),
		visitClear: endpoint(
			paging(contract.visitClearQuerySchema),
			contract.visitClearedSchema,
			(days, { author }) => visitors.clear(days, author),
		),
		exportSnapshot: endpoint(empty, contract.exportSnapshotSchema, () => {
			const { url, readerOrigin } = deps.config;
			return { ...cms.snapshot(), submissions: readerOrigin ? { url, readerOrigin } : null };
		}),
		deploySettingsGet: endpoint(empty, contract.deploySettingsSchema, () => deploy.settings()),
		deploySettingsUpdate: endpoint(
			body(contract.deploySettingsUpdateSchema),
			contract.deploySettingsSchema,
			(input, { author }) => deploy.update(input, author),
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
			if (readerPaths.has(path)) {
				c.header(
					'Vary',
					method === 'OPTIONS'
						? 'Origin, Access-Control-Request-Method, Access-Control-Request-Headers'
						: 'Origin',
				);
				if (!deps.config.readerOrigin || c.req.header('Origin') !== deps.config.readerOrigin)
					throw new ApiError('forbidden', '不允许的读者来源');
				c.header('Access-Control-Allow-Origin', deps.config.readerOrigin);
			}
			const identity: Identity = access === 'public' ? { kind: 'guest' } : auth.identity(c);
			requireAccess(identity, access);
			if (name === 'login' || (method !== 'GET' && identity.kind === 'session'))
				auth.verifyOrigin(c);
			if (
				![
					'commentList',
					'postList',
					'mediaList',
					'mediaDelete',
					'trashPostList',
					'activityList',
					'visitReport',
					'visitClear',
				].includes(name)
			)
				query(noQuery, c);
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
	app.all(contract.MCP_PATH, mcpEndpoint(deps, auth, store, cms, media, tickets, deploy, visitors));
	if (deps.config.staticDir) app.get('*', adminFiles(deps.config.staticDir, base));
	app.notFound(() => missing());
	app.onError((error, c) => {
		if (!(error instanceof ApiError)) report(deps, error, c.req.method, routePath(c));
		const problem = error instanceof ApiError ? error : new ApiError('internal', '服务端处理失败');
		c.header('Cache-Control', 'no-store');
		if (problem.retryAfter) c.header('Retry-After', String(problem.retryAfter));
		if (problem.code === 'unauthenticated') c.header('WWW-Authenticate', 'Bearer');
		return c.json(
			contract.errorResponseSchema.parse(problemBody(problem)),
			statusCodes[problem.code],
		);
	});
	return Object.assign(app, {
		close: async () => {
			jobs.close();
			await deploy.close();
		},
	});
}
