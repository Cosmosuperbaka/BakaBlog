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
	const tools = contract.mcpTools;
	const names = Object.keys(tools) as contract.McpToolName[];
	const definitions = names.map((name) => {
		const schema = z.toJSONSchema(tools[name].input, { io: 'input' });
		return {
			name,
			description: tools[name].description,
			inputSchema: ToolSchema.shape.inputSchema.parse({ ...schema, type: 'object' }),
		};
	});
	// 清单将输入类型擦除为 ZodType；只在按工具名完成运行时校验后收窄类型。
	function operation<T, R extends Record<string, unknown> | Promise<Record<string, unknown>>>(
		action: (input: T, token: Token) => R,
	) {
		return (input: unknown, token: Token) => action(input as T, token);
	}
	type Ref = { id: string };
	const handlers = {
		get_site: operation(() => ({ site: store.settings.get('site'), stats: cms.stats() })),
		list_posts: operation(cms.listPosts),
		get_post: operation((ref: Ref | { slug: string }) =>
			'id' in ref
				? store.posts.get(ref.id)
				: (store.posts.list('WHERE slug=?', ref.slug)[0] ?? missing()),
		),
		list_tags: operation(cms.tags),
		create_post: operation((value: contract.PostCreate, t) => cms.createPost(value, t.name)),
		update_post: operation((value: Ref & { patch: contract.PostUpdate }, t) =>
			cms.updatePost(value.id, value.patch, t.name),
		),
		list_post_revisions: operation((ref: Ref) => cms.listRevisions(ref.id)),
		publish_post: operation((ref: Ref) => cms.publishPost(ref.id, 'published')),
		unpublish_post: operation((ref: Ref) => cms.publishPost(ref.id, 'draft')),
		list_notes: operation(cms.listNotes),
		create_note: operation(cms.createNote),
		upload_media: operation((value: z.output<typeof contract.mcpUploadMediaSchema>) => {
			if (value.dataBase64.length > 4 * Math.ceil(media.limit / 3))
				throw new ApiError('payload_too_large', '图片超过大小限制');
			const data = Buffer.from(value.dataBase64, 'base64');
			if (data.toString('base64') !== value.dataBase64)
				invalid('dataBase64', '需要有效的 base64 编码');
			return media.save(data, value.filename);
		}),
		list_deploys: operation(deploy.list),
		trigger_deploy: operation((_, t) => deploy.trigger(t.name, 'manual')),
	} satisfies Record<contract.McpToolName, unknown>;
	return async (c: Context) => {
		c.header('Cache-Control', 'no-store');
		const token = auth.identity(c);
		if (token.kind !== 'token') throw new ApiError('unauthenticated', 'MCP 需要 Bearer 令牌');
		if (c.req.header('Origin') !== undefined) auth.verifyOrigin(c);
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
				const input = parseInput(tools[name].input, params.arguments ?? {});
				// 文件写入分阶段提交，网络请求也在数据库事务外等待。
				result = await (name === 'upload_media' || name === 'trigger_deploy'
					? handlers[name](input, token)
					: deploy.run(
							token.name,
							() => handlers[name](input, token),
							!['content:read', 'site:deploy'].includes(tools[name].scope),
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
