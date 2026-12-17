import * as contract from '@bakablog/contract';
import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import { WebStandardStreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js';
import {
	CallToolRequestSchema,
	ListToolsRequestSchema,
	ToolSchema,
} from '@modelcontextprotocol/sdk/types.js';
import type { Context } from 'hono';
import { z } from 'zod';
import { type authentication, type Identity, requireAccess } from './auth.ts';
import { noQuery, query } from './body.ts';
import type { content } from './content.ts';
import type { Documents } from './db.ts';
import type { deployments } from './deploy.ts';
import type { Dependencies } from './deps.ts';
import { ApiError, invalid, missing, parseInput, problemBody, report } from './errors.ts';
import type { mediaFiles } from './media.ts';

export function mcpEndpoint(
	deps: Dependencies,
	auth: ReturnType<typeof authentication>,
	store: Documents,
	cms: ReturnType<typeof content>,
	media: ReturnType<typeof mediaFiles>,
	deploy: ReturnType<typeof deployments>,
) {
	type Token = Extract<Identity, { kind: 'token' }>;
	type ToolInputs = {
		[Name in contract.McpToolName]: z.output<(typeof contract.mcpTools)[Name]['input']>;
	};
	const tools: {
		[Name in contract.McpToolName]: contract.McpToolDef<z.ZodType<ToolInputs[Name]>>;
	} = contract.mcpTools;
	const names = Object.keys(tools) as contract.McpToolName[];
	const definitions = names.map((name) => {
		const schema = z.toJSONSchema(tools[name].input, { io: 'input' });
		return {
			name,
			description: tools[name].description,
			inputSchema: ToolSchema.shape.inputSchema.parse({ ...schema, type: 'object' }),
		};
	});
	type ToolResult = Record<string, unknown>;
	const handlers: {
		[Name in contract.McpToolName]: (
			input: ToolInputs[Name],
			token: Token,
		) => ToolResult | Promise<ToolResult>;
	} = {
		list_comments: (q) => ({
			warning: contract.untrustedCommentWarning,
			untrustedReaderContent: cms.comments.list(q),
		}),
		approve_comment: ({ id }, t) => ({ changed: cms.comments.moderate(id, 'approved', t.name) }),
		spam_comment: ({ id }, t) => ({ changed: cms.comments.moderate(id, 'spam', t.name) }),
		reply_comment: ({ id, body }, t) => ({ id: cms.comments.reply(id, body, t.name).id }),
		get_site: () => ({ site: store.settings.get('site'), stats: cms.stats() }),
		get_writing_guide: cms.guide,
		check_post: ({ id }) => cms.checkPost(id),
		schedule_post: ({ id, ...input }, t) => cms.schedulePost(id, input, t.name),
		list_posts: (q) => cms.listPosts(q),
		get_post: (ref) =>
			'id' in ref
				? cms.getPost(ref.id)
				: (store.posts.list('WHERE slug=? AND deleted_at IS NULL', ref.slug)[0] ?? missing()),
		list_tags: cms.tags,
		create_post: (value, t) => cms.createPost(value, t),
		update_post: ({ id, expectedVersion, patch }, t) =>
			cms.updatePost(id, { ...patch, expectedVersion }, t),
		list_post_revisions: (ref) => cms.listRevisions(ref.id),
		get_post_revision: ({ id, revisionId }) => cms.revisionById(id, revisionId),
		restore_post_revision: ({ id, revisionId, expectedVersion }, t) =>
			cms.restore(id, revisionId, expectedVersion, t),
		publish_post: (ref, t) => cms.publishPost(ref.id, ref.expectedVersion, t.name),
		unpublish_post: (ref, t) => cms.unpublishPost(ref.id, t.name),
		list_notes: cms.listNotes,
		create_note: cms.createNote,
		update_note: ({ id, expectedVersion, patch }, t) =>
			cms.updateNote(id, { ...patch, expectedVersion }, t),
		list_albums: cms.listAlbums,
		create_album: (v, t) => cms.createAlbum(v, t.name),
		update_album: ({ id, expectedVersion, patch }, t) =>
			cms.updateAlbum(id, { ...patch, expectedVersion }, t),
		publish_album: ({ id, expectedVersion }, t) =>
			cms.publishAlbum(id, 'published', t.name, expectedVersion),
		unpublish_album: ({ id }, t) => cms.publishAlbum(id, 'draft', t.name),
		list_media: media.list,
		upload_media: (value, t) => {
			if (value.dataBase64.length > 4 * Math.ceil(media.limit / 3))
				throw new ApiError('payload_too_large', '图片超过大小限制');
			const data = Buffer.from(value.dataBase64, 'base64');
			if (data.toString('base64') !== value.dataBase64)
				invalid('dataBase64', '需要有效的 base64 编码');
			return media.save(data, value.filename, t.name);
		},
		list_deploys: deploy.list,
		trigger_deploy: (_, t) => deploy.trigger(t.name, 'manual'),
	};
	function prepare<Name extends contract.McpToolName>(name: Name, raw: unknown, token: Token) {
		const input: ToolInputs[Name] = parseInput(tools[name].input, raw);
		return () => handlers[name](input, token);
	}
	return async (c: Context) => {
		c.header('Cache-Control', 'no-store');
		const token = auth.identity(c);
		if (token.kind !== 'token') throw new ApiError('unauthenticated', 'MCP 需要 Bearer 令牌');
		if (c.req.header('Origin') !== undefined) auth.verifyOrigin(c);
		query(noQuery, c);
		if (c.req.method !== 'POST')
			return new Response(null, { status: 405, headers: { Allow: 'POST' } });
		const server = new Server(
			{ name: 'bakablog', version: '1' },
			{
				capabilities: { tools: {} },
				instructions:
					'博客分生活向（life）和技术向（tech）。先上传配图，再用图片路径建文章草稿，检查正文后发布。',
			},
		);
		server.setRequestHandler(ListToolsRequestSchema, async () => ({
			tools: definitions.filter((tool) => token.record.scopes.includes(tools[tool.name].scope)),
		}));
		server.setRequestHandler(CallToolRequestSchema, async ({ params }) => {
			let result: Record<string, unknown>;
			let isError = false;
			try {
				const name = names.find((key) => key === params.name);
				if (!name) throw new ApiError('not_found', '找不到指定工具');
				requireAccess(token, tools[name].scope);
				const run = prepare(name, params.arguments ?? {}, token);
				// 文件写入分阶段提交，网络请求和图表试画也在数据库事务外等待。
				const outside =
					name === 'upload_media' || name === 'trigger_deploy' || name === 'check_post';
				result = await (outside
					? run()
					: deploy.run(
							token.name,
							run,
							!['content:read', 'comments:read', 'site:deploy'].includes(tools[name].scope),
						));
			} catch (error) {
				if (!(error instanceof ApiError)) report(deps, error, c.req.method, contract.MCP_PATH);
				result = problemBody(
					error instanceof ApiError ? error : new ApiError('internal', '服务端处理失败'),
				);
				isError = true;
			}
			return {
				structuredContent: result,
				content: [{ type: 'text', text: JSON.stringify(result) }],
				isError,
			};
		});
		const transport = new WebStandardStreamableHTTPServerTransport({
			enableJsonResponse: true,
			maxRequestBodySize: Math.max(3 * 1024 * 1024, 4 * Math.ceil(media.limit / 3) + 65536),
		});
		try {
			await server.connect(transport);
			return await transport.handleRequest(c.req.raw);
		} finally {
			await server.close();
		}
	};
}
