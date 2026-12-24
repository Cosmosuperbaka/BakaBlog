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
import { ApiError, invalid, parseInput, problemBody, report } from './errors.ts';
import type { mediaFiles } from './media.ts';
import type { uploadTickets } from './upload-tickets.ts';
import type { visits } from './visits.ts';

export function mcpEndpoint(
	deps: Dependencies,
	auth: ReturnType<typeof authentication>,
	store: Documents,
	cms: ReturnType<typeof content>,
	media: ReturnType<typeof mediaFiles>,
	tickets: ReturnType<typeof uploadTickets>,
	deploy: ReturnType<typeof deployments>,
	visitors: ReturnType<typeof visits>,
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
		const { title, description, effect, input } = tools[name];
		const schema = z.toJSONSchema(input, { io: 'input' });
		return {
			name,
			title,
			description,
			inputSchema: ToolSchema.shape.inputSchema.parse({ ...schema, type: 'object' }),
			annotations: { readOnlyHint: effect === 'read', destructiveHint: effect === 'change' },
		};
	});
	type ToolResult = Record<string, unknown>;
	/** 写完只回各项信息：正文是对方刚送来的，几万字再送回去只占它的地方。 */
	const brief = ({ body: _body, ...post }: contract.Post) => post;
	const handlers: {
		[Name in contract.McpToolName]: (
			input: ToolInputs[Name],
			token: Token,
		) => ToolResult | Promise<ToolResult>;
	} = {
		list_comments: (q) =>
			({
				warning: contract.untrustedCommentWarning,
				untrustedReaderContent: cms.comments.list(q),
			}) satisfies contract.McpCommentListResult,
		approve_comment: ({ id }, t) => ({ changed: cms.comments.moderate(id, 'approved', t.name) }),
		spam_comment: ({ id }, t) => ({ changed: cms.comments.moderate(id, 'spam', t.name) }),
		reply_comment: ({ id, body }, t) => ({ id: cms.comments.reply(id, body, t.name).id }),
		get_site: () => ({ site: store.settings.get('site'), stats: cms.stats() }),
		get_visits: ({ range }) =>
			({
				warning: contract.untrustedVisitWarning,
				untrustedReaderContent: visitors.report(range, contract.mcpVisitLists),
			}) satisfies contract.McpVisitReportResult,
		get_writing_guide: cms.guide,
		check_post: ({ id }) => cms.checkPost(id),
		schedule_post: ({ id, ...input }, t) => brief(cms.schedulePost(id, input, t.name)),
		list_posts: (q) => cms.listPosts(q),
		get_post: ({ id, slug = '' }) => (id ? cms.getPost(id) : cms.postBySlug(slug)),
		list_tags: cms.tags,
		create_post: (value, t) => brief(cms.createPost(value, t)),
		update_post: ({ id, expectedVersion, patch }, t) =>
			brief(cms.updatePost(id, { ...patch, expectedVersion }, t)),
		list_post_revisions: (ref) => cms.listRevisions(ref.id),
		get_post_revision: ({ id, revisionId }) => cms.revisionById(id, revisionId),
		restore_post_revision: ({ id, revisionId, expectedVersion }, t) =>
			brief(cms.restore(id, revisionId, expectedVersion, t)),
		publish_post: (ref, t) => brief(cms.publishPost(ref.id, ref.expectedVersion, t.name)),
		unpublish_post: (ref, t) => brief(cms.unpublishPost(ref.id, t.name)),
		list_media: media.list,
		request_upload: (_, t) => tickets.issue(t.record),
		upload_media: ({ filename, dataBase64 }, t) => {
			const encoded = dataBase64.replace(/^\s*data:[^,]*;base64,/i, '').replace(/\s+/g, '');
			if (encoded.length > 4 * Math.ceil(media.limit / 3))
				throw new ApiError('payload_too_large', '图片超过大小限制');
			const data = Buffer.from(encoded, 'base64');
			if (data.toString('base64') !== encoded) invalid('dataBase64', '需要有效的 base64 编码');
			return media.save(data, filename, t.name);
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
				instructions: contract.mcpInstructions,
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
					: deploy.run(token.name, run, tools[name].effect !== 'read'));
			} catch (error) {
				if (!(error instanceof ApiError)) report(deps, error, c.req.method, contract.MCP_PATH);
				const problem =
					error instanceof ApiError ? error : new ApiError('internal', '服务端处理失败');
				// 后台那句是给人对照着选版本的；模型看到新序号，最省事的做法就是换上重试，正好盖掉别人刚写的。
				const body = problemBody(problem);
				if (problem.version !== undefined)
					body.error.message =
						'文章刚在别处改过。先用 get_post 重读，把你的改动合进最新的内容再写，不要只换个序号重试';
				result = body;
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
			// base64 比原图大三分之一，折了行还要再大一点。
			maxRequestBodySize: Math.max(3 * 1024 * 1024, 1.5 * media.limit),
		});
		try {
			await server.connect(transport);
			return await transport.handleRequest(c.req.raw);
		} finally {
			await server.close();
		}
	};
}
