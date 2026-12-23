import * as contract from '@bakablog/contract';
import { z } from 'zod';

type Code = contract.ErrorCode | 'network' | 'cancelled' | 'invalid_response';
export class ApiError extends Error {
	readonly status: number;
	readonly code: Code;
	readonly fields: Record<string, string>;

	readonly version: number | undefined;
	constructor(
		status: number,
		code: Code,
		message: string,
		fields: Record<string, string> = {},
		version?: number,
	) {
		super(message);
		this.name = 'ApiError';
		this.status = status;
		this.code = code;
		this.fields = fields;
		this.version = version;
	}
}

function validate<Output>(schema: z.ZodType<Output>, data: unknown): Output {
	const result = schema.safeParse(data);
	if (result.success) return result.data;
	const fields: Record<string, string> = Object.create(null);
	for (const issue of result.error.issues) {
		if (issue.code === 'unrecognized_keys') {
			for (const key of issue.keys) fields[[...issue.path, key].join('.')] = '未知字段';
		} else fields[issue.path.join('.') || '$'] = issue.message;
	}
	throw new ApiError(0, 'invalid_input', '请检查输入', fields);
}

export type Transport = (path: string, init: RequestInit) => Promise<Response>;
export interface UploadOptions {
	signal?: AbortSignal;
	progress?: (fraction: number) => void;
}

/** 不收的文件当场说明，不白传一趟；认不出类型的 HEIC 照片看后缀。 */
function refusal({ name, type }: File) {
	if (/^image\/hei[cf]/.test(type) || /\.hei[cf]$/i.test(name)) return contract.refusedImage.heic;
	return contract.mediaMimeSchema.safeParse(type).success ? null : contract.refusedImage.other;
}

function uploadWithProgress(progress: (fraction: number) => void): Transport {
	return (path, { method, body, signal }) =>
		new Promise((resolve, reject) => {
			const xhr = new XMLHttpRequest();
			const abort = () => xhr.abort();
			xhr.open(method ?? contract.routes.mediaUpload.method, path);
			xhr.upload.onprogress = (event) => {
				if (event.lengthComputable && event.total > 0) progress(event.loaded / event.total);
			};
			xhr.onload = () =>
				resolve(new Response(xhr.status === 204 ? null : xhr.responseText, { status: xhr.status }));
			xhr.onerror = xhr.onabort = xhr.ontimeout = reject;
			xhr.onloadend = () => signal?.removeEventListener('abort', abort);
			signal?.addEventListener('abort', abort, { once: true });
			xhr.send(body as FormData);
		});
}

interface RequestOptions {
	params?: Record<string, string>;
	query?: Record<string, unknown>;
	init?: RequestInit;
	transport?: Transport;
}

export function createClient(options: { fetch?: Transport; onExpired?: () => void } = {}) {
	const transport = options.fetch ?? fetch;
	async function request<Output>(
		name: contract.RouteName,
		response: z.ZodType<Output>,
		opts: RequestOptions = {},
	): Promise<Output> {
		const { method, access } = contract.routes[name];
		const query = new URLSearchParams();
		for (const [key, value] of Object.entries(opts.query ?? {})) {
			if (value !== undefined) query.set(key, String(value));
		}
		const path = contract.buildPath(name, opts.params) + (query.size ? `?${query}` : '');
		const init: RequestInit = { method, credentials: 'same-origin', ...opts.init };
		try {
			init.signal?.throwIfAborted();
			const result = await (opts.transport ?? transport)(path, init);
			const { status } = result;
			if (status === 401 && access !== 'public') options.onExpired?.();
			// 说的是给站主看的话：网关的报错页、更新后没刷新的旧页面，都会走到这里。
			const invalid = new ApiError(
				status,
				'invalid_response',
				status >= 500 ? '服务器出错了，稍后再试' : '服务器的回应和这个页面对不上，刷新后再试',
			);
			let data: unknown;
			if (result.ok && (name === 'mediaFile' || name === 'backupDownload')) {
				const mime = result.headers.get('content-type')?.split(';')[0];
				if (
					name === 'backupDownload'
						? mime !== 'application/zip'
						: !contract.mediaMimeSchema.safeParse(mime).success
				)
					throw invalid;
				const file = await result.blob();
				data =
					name === 'backupDownload'
						? { file, missing: Number(result.headers.get(contract.MISSING_MEDIA_HEADER)) }
						: file;
			} else if (status !== 204) {
				const text = await result.text();
				try {
					data = JSON.parse(text);
				} catch {
					throw invalid;
				}
			}
			if (!result.ok) {
				const problem = contract.errorResponseSchema.safeParse(data);
				if (!problem.success) throw invalid;
				const { code, message, fields, version } = problem.data.error;
				throw new ApiError(status, code, message, fields, version);
			}
			const parsed = response.safeParse(data);
			if (!parsed.success) throw invalid;
			return parsed.data;
		} catch (error) {
			if (error instanceof ApiError) throw error;
			if (init.signal?.aborted) throw new ApiError(0, 'cancelled', '已取消');
			throw new ApiError(0, 'network', '网络请求失败');
		}
	}
	function read<Output>(name: contract.RouteName, response: z.ZodType<Output>) {
		return () => request(name, response);
	}
	function one<Output>(name: contract.RouteName, response: z.ZodType<Output>) {
		return (id: string) => request(name, response, { params: { id } });
	}
	function list<Query extends Record<string, unknown>, Output>(
		name: contract.RouteName,
		schema: z.ZodType<Query>,
		response: z.ZodType<Output>,
	) {
		return async (query: Partial<Query> = {}) =>
			request(name, response, { query: validate(schema, query) });
	}
	function json(schema: z.ZodType, data: unknown) {
		return {
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify(validate(schema, data)),
		};
	}
	function write<Input extends z.ZodType, Output>(
		name: contract.RouteName,
		schema: Input,
		response: z.ZodType<Output>,
	) {
		return async (data: z.input<Input>) => request(name, response, { init: json(schema, data) });
	}
	function change<Input extends z.ZodType, Output>(
		name: contract.RouteName,
		schema: Input,
		response: z.ZodType<Output>,
	) {
		return async (id: string, data: z.input<Input>) =>
			request(name, response, { params: { id }, init: json(schema, data) });
	}
	const empty = z.void();
	const binary = z.instanceof(Blob);
	const archive = z.strictObject({ file: binary, missing: z.int().nonnegative() });
	return {
		login: write('login', contract.loginRequestSchema, contract.authResponseSchema),
		logout: read('logout', contract.authResponseSchema),
		session: read('session', contract.sessionResponseSchema),
		commentSubmit: write(
			'commentSubmit',
			contract.commentSubmitSchema,
			contract.submissionReceivedSchema,
		),
		commentPreflight: () =>
			request('commentPreflight', empty, {
				init: {
					headers: {
						'Access-Control-Request-Method': contract.routes.commentSubmit.method,
						'Access-Control-Request-Headers': 'content-type',
					},
				},
			}),
		commentList: list(
			'commentList',
			contract.commentListQuerySchema,
			contract.commentListResponseSchema,
		),
		commentStatus: change('commentStatus', contract.commentStatusInputSchema, empty),
		commentDelete: one('commentDelete', contract.commentCountSchema),
		commentReply: change('commentReply', contract.commentReplySchema, contract.adminCommentSchema),
		commentSourceSpam: one('commentSourceSpam', contract.commentCountSchema),
		commentBatchStatus: write(
			'commentBatchStatus',
			contract.commentBatchStatusSchema,
			contract.commentCountSchema,
		),
		commentBatchDelete: write(
			'commentBatchDelete',
			contract.commentBatchSchema,
			contract.commentCountSchema,
		),
		postList: list('postList', contract.postListQuerySchema, contract.postListResponseSchema),
		postCreate: write('postCreate', contract.postCreateSchema, contract.postSchema),
		postGet: one('postGet', contract.postSchema),
		postUpdate: change('postUpdate', contract.postUpdateSchema, contract.postSchema),
		postDelete: one('postDelete', empty),
		postPublish: change('postPublish', contract.contentPreconditionSchema, contract.postSchema),
		postUnpublish: one('postUnpublish', contract.postSchema),
		postSlugRelease: (id: string, slug: string) =>
			request('postSlugRelease', contract.postSchema, { params: { id, slug } }),
		postSchedule: change('postSchedule', contract.postScheduleSchema, contract.postSchema),
		postCheck: one('postCheck', contract.postCheckSchema),
		postRevisionList: one('postRevisionList', contract.postRevisionListResponseSchema),
		postRevisionGet: (id: string, revisionId: string) =>
			request('postRevisionGet', contract.postRevisionSchema, { params: { id, revisionId } }),
		postRevisionRestore: async (
			id: string,
			revisionId: string,
			data: contract.ContentPrecondition,
		) =>
			request('postRevisionRestore', contract.postSchema, {
				params: { id, revisionId },
				init: json(contract.contentPreconditionSchema, data),
			}),
		trashPostList: list(
			'trashPostList',
			contract.postListQuerySchema,
			contract.postListResponseSchema,
		),
		trashPostRestore: one('trashPostRestore', contract.postSchema),
		trashPostPurge: one('trashPostPurge', empty),
		friendList: read('friendList', contract.friendListResponseSchema),
		friendCreate: write('friendCreate', contract.friendInputSchema, contract.friendSchema),
		friendUpdate: change('friendUpdate', contract.friendUpdateSchema, contract.friendSchema),
		friendDelete: one('friendDelete', empty),
		friendApply: write(
			'friendApply',
			contract.friendApplySchema,
			contract.submissionReceivedSchema,
		),
		friendApplyPreflight: () =>
			request('friendApplyPreflight', empty, {
				init: {
					headers: {
						'Access-Control-Request-Method': contract.routes.friendApply.method,
						'Access-Control-Request-Headers': 'content-type',
					},
				},
			}),
		friendApplicationList: read(
			'friendApplicationList',
			contract.friendApplicationListResponseSchema,
		),
		friendApplicationApprove: one('friendApplicationApprove', contract.friendSchema),
		friendApplicationReject: one('friendApplicationReject', empty),
		aboutGet: read('aboutGet', contract.aboutSchema),
		aboutUpdate: write('aboutUpdate', contract.aboutUpdateSchema, contract.aboutSchema),
		tagList: read('tagList', contract.tagListResponseSchema),
		mediaList: list('mediaList', contract.mediaListQuerySchema, contract.mediaListResponseSchema),
		mediaUsage: one('mediaUsage', contract.mediaUsageResponseSchema),
		mediaDelete: async (id: string, query: contract.MediaDeleteQuery = {}) =>
			request('mediaDelete', empty, {
				params: { id },
				query: validate(contract.mediaDeleteQuerySchema, query),
			}),
		mediaFile: (id: string, filename: string) =>
			request('mediaFile', binary, { params: { id, filename } }),
		async mediaUpload(file: File, { signal, progress }: UploadOptions = {}) {
			const refused = refusal(file);
			if (refused) throw new ApiError(0, 'invalid_input', refused);
			const body = new FormData();
			body.set('file', file);
			return request('mediaUpload', contract.mediaSchema, {
				init: { body, signal: signal ?? null },
				transport: progress && !options.fetch ? uploadWithProgress(progress) : transport,
			});
		},
		siteSettingsGet: read('siteSettingsGet', contract.siteSettingsSchema),
		siteSettingsUpdate: write(
			'siteSettingsUpdate',
			contract.siteSettingsUpdateSchema,
			contract.siteSettingsSchema,
		),
		deploySettingsGet: read('deploySettingsGet', contract.deploySettingsSchema),
		deploySettingsUpdate: write(
			'deploySettingsUpdate',
			contract.deploySettingsUpdateSchema,
			contract.deploySettingsSchema,
		),
		writingGuideGet: read('writingGuideGet', contract.writingGuideSchema),
		writingGuideUpdate: write(
			'writingGuideUpdate',
			contract.writingGuideUpdateSchema,
			contract.writingGuideSchema,
		),
		tokenList: read('tokenList', contract.apiTokenListResponseSchema),
		tokenCreate: write(
			'tokenCreate',
			contract.apiTokenCreateSchema,
			contract.apiTokenCreatedSchema,
		),
		tokenDelete: one('tokenDelete', empty),
		deployList: read('deployList', contract.deployListResponseSchema),
		deployTrigger: read('deployTrigger', contract.deployRecordSchema),
		activityList: list(
			'activityList',
			contract.activityListQuerySchema,
			contract.activityListResponseSchema,
		),
		backupDownload: read('backupDownload', archive),
		stats: read('stats', contract.statsResponseSchema),
		exportSnapshot: read('exportSnapshot', contract.exportSnapshotSchema),
		// 短时上传地址只给 Agent 的命令行用。
	} satisfies Record<Exclude<contract.RouteName, 'mediaReceive'>, unknown>;
}

export type Client = ReturnType<typeof createClient>;
