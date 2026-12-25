import { once } from 'node:events';
import { mkdirSync, writeFileSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import { type AddressInfo, connect } from 'node:net';
import { join } from 'node:path';
import { exportSnapshotSchema } from '@bakablog/contract';
import { serve } from '@hono/node-server';
import { expect, it, vi } from 'vitest';
import { createApp } from '../app.ts';
import { configuration } from '../config.ts';
import { shutdown } from '../shutdown.ts';
import { failure, fixture, origin, readerOrigin, success } from './fixture.ts';

/** 装上一份管理界面：入口页里写的是相对地址，和构建出来的一样。 */
async function hosted(url: string) {
	const f = await fixture({ url });
	const dir = join(f.mediaDir, 'admin');
	mkdirSync(dir);
	writeFileSync(
		join(dir, 'index.html'),
		'<html lang="zh-CN"><link href="./icon.png"><script src="./app-Qwer1234.js"></script>',
	);
	writeFileSync(join(dir, 'app-Qwer1234.js'), 'void 0');
	return { ...f, app: createApp({ ...f.deps, config: { ...f.deps.config, staticDir: dir } }) };
}

it('管理页面回退、缓存、安全响应头和保留路径', async () => {
	const { app } = await hosted('https://example.com');
	for (const url of ['/', '/index.html', '/posts/edit/1']) {
		const res = await app.request(url);
		expect(await res.text()).toBe(
			'<html data-base="" lang="zh-CN"><link href="/icon.png"><script src="/app-Qwer1234.js"></script>',
		);
		expect(res.headers.get('Cache-Control')).toBe('no-store');
		expect(res.headers.get('Content-Security-Policy')).toContain("script-src 'self'");
	}
	const asset = await app.request('/app-Qwer1234.js');
	expect(asset.headers.get('Cache-Control')).toContain('immutable');
	expect(await asset.text()).toBe('void 0');
	for (const path of ['/api/missing', '/media/missing', '/mcp/missing'])
		await failure(app.request(path), 404, 'not_found');
	// 升级后还开着的旧页面来要旧脚本，不能拿首页顶替；没有登记过的发现地址也一样。
	for (const path of [
		'/app-Old12345.js',
		'/assets/a/b.css',
		'/.well-known/oauth-protected-resource',
	])
		await failure(app.request(path), 404, 'not_found');
	await failure(app.request('/..%2fprivate'), 400, 'invalid_input');
	await failure(app.request('/..%5cprivate'), 400, 'invalid_input');
	await failure((await fixture()).app.request('/posts/edit/1'), 404, 'not_found');
});

it('放在一段路径下时，页面、接口、图片和 MCP 都从那里开始，别的路径一概没有', async () => {
	const { app, request, login, token } = await hosted('https://example.com/cms');
	for (const path of ['/cms', '/cms/', '/cms/posts/edit/1'])
		expect(await (await app.request(path)).text()).toBe(
			'<html data-base="/cms" lang="zh-CN"><link href="/cms/icon.png"><script src="/cms/app-Qwer1234.js"></script>',
		);
	expect(await (await app.request('/cms/app-Qwer1234.js')).text()).toBe('void 0');
	expect((await app.request('/cms/api/auth/session')).status).toBe(200);
	for (const path of [
		'/',
		'/cmsx',
		'/posts/edit/1',
		'/app-Qwer1234.js',
		'/api/auth/session',
		'/mcp',
		'/cms/api/missing',
		'/cms/media/missing',
		'/cms/.well-known/oauth-protected-resource',
	])
		await failure(app.request(path), 404, 'not_found');
	await failure(app.request('/cms/..%2fprivate'), 400, 'invalid_input');
	// 会话的 Cookie 照旧带 __Host- 前缀，只能写根路径。
	expect(await login()).toMatch(/^__Host-bakablog=.*Path=\/;/);
	const { token: secret } = await token(['site:build', 'media:write', 'content:read']);
	const auth = `Bearer ${secret}`;
	const { submissions } = await success(exportSnapshotSchema, request('exportSnapshot', { auth }));
	expect(submissions).toEqual({ url: 'https://example.com/cms', readerOrigin });
	const upload = await app.request('/cms/mcp', {
		method: 'POST',
		headers: {
			Authorization: auth,
			Accept: 'application/json, text/event-stream',
			'Content-Type': 'application/json',
		},
		body: JSON.stringify({
			jsonrpc: '2.0',
			id: 1,
			method: 'tools/call',
			params: { name: 'request_upload', arguments: {} },
		}),
	});
	expect(await upload.text()).toContain('https://example.com/cms/api/');
});

it('内部异常记录请求方法、路由与栈位置，响应不泄露细节', async () => {
	const error = vi.fn();
	const f = await fixture({}, { logger: { error } });
	await f.login();
	f.db.exec('DROP TABLE posts');
	await failure(f.request('stats'), 500, 'internal');
	expect(error).toHaveBeenCalledWith({
		method: 'GET',
		path: '/api/stats',
		cause: expect.stringContaining('SQLITE'),
		location: expect.stringMatching(/content[.]ts/),
	});
});

it('启动配置写错时说清楚是哪一项，不把钩子地址写进错误里', () => {
	const base = { CMS_PASSWORD_HASH: '散列' };
	const live = { ...base, NODE_ENV: 'production', CMS_URL: 'https://cms.example.com' };
	const reader = { ...live, CMS_READER_ORIGIN: 'https://example.com' };
	expect(configuration(base, 3000)).toMatchObject({
		url: 'http://localhost:3000',
		trustedProxyHops: 0,
		commentLimit10m: 3,
		production: false,
		hookOrigins: [],
	});
	// 环境变量里留空等于没填。
	expect(configuration({ ...base, CMS_COMMENT_LIMIT_DAY: '', CMS_URL: '' }, 8080)).toMatchObject({
		url: 'http://localhost:8080',
		commentLimitDay: 20,
	});
	expect(configuration({ ...live, CMS_URL: 'https://www.example.com/cms/' }, 80).url).toBe(
		'https://www.example.com/cms',
	);
	const hooks = 'https://a.example.com, https://b.example.com:8443';
	expect(
		configuration({ ...reader, CMS_TRUSTED_PROXY_HOPS: '1', CMS_DEPLOY_HOOK_ORIGINS: hooks }, 80),
	).toMatchObject({
		trustedProxyHops: 1,
		hookOrigins: ['https://a.example.com', 'https://b.example.com:8443'],
	});
	const platform = { CMS_DEPLOY_HOOK_TOKEN: 'build-token', CMS_DEPLOY_HOOK_BODY: '{"ref":"main"}' };
	expect(configuration({ ...base, ...platform }, 80)).toMatchObject({
		hookToken: 'build-token',
		hookBody: '{"ref":"main"}',
	});
	for (const [env, message] of [
		[{}, 'CMS_PASSWORD_HASH'],
		[{ ...base, NODE_ENV: 'production' }, 'CMS_URL'],
		[{ ...live, CMS_URL: 'cms.example.com' }, 'CMS_URL 不是后台的地址'],
		[{ ...live, CMS_URL: 'https://name:secret@cms.example.com' }, 'CMS_URL 不是后台的地址'],
		[{ ...live, CMS_URL: 'http://cms.example.com' }, 'CMS_URL 要用 https'],
		[reader, 'CMS_TRUSTED_PROXY_HOPS'],
		[{ ...reader, CMS_TRUSTED_PROXY_HOPS: '0' }, 'CMS_TRUSTED_PROXY_HOPS'],
		[{ ...reader, CMS_TRUSTED_PROXY_HOPS: '一层' }, 'CMS_TRUSTED_PROXY_HOPS'],
		[{ ...live, CMS_DEPLOY_HOOK_ORIGINS: 'https://a.example.com,secret' }, '第 2 项不是网站来源'],
		[{ ...live, CMS_DEPLOY_HOOK_ORIGINS: 'https://a.example.com/secret' }, '第 1 项不是网站来源'],
		[{ ...live, CMS_DEPLOY_HOOK_ORIGINS: 'http://a.example.com' }, '第 1 项要用 https'],
		[{ ...live, CMS_DEPLOY_HOOK_TOKEN: 'secret\n' }, 'CMS_DEPLOY_HOOK_TOKEN'],
		[{ ...live, CMS_DEPLOY_HOOK_BODY: 'ref=secret' }, 'CMS_DEPLOY_HOOK_BODY 不是 JSON'],
	] as const) {
		expect(() => configuration(env, 80)).toThrow(message);
		expect(() => configuration(env, 80)).not.toThrow('secret');
	}
});

const port = (server: Server) => (server.address() as AddressInfo).port;

it('停机时等传得完的请求，到点还没传完的断开，然后才收尾', async () => {
	const answers = new Map<string, () => void>();
	const server = createServer((request, response) => {
		answers.set(request.url ?? '', () => response.end('好'));
	}).listen(0, '127.0.0.1');
	await once(server, 'listening');
	const quick = fetch(`http://127.0.0.1:${port(server)}/quick`);
	const stuck = fetch(`http://127.0.0.1:${port(server)}/stuck`);
	const failed = expect(stuck).rejects.toThrow();
	await vi.waitFor(() => expect(answers.size).toBe(2));
	const finish = vi.fn(async () => {});
	const stopped = shutdown(server, finish, 50);
	answers.get('/quick')?.();
	expect(await (await quick).text()).toBe('好');
	expect(finish).not.toHaveBeenCalled();
	await stopped;
	await failed;
	expect(finish).toHaveBeenCalledTimes(1);
});

it('请求传到一半断开，不当作服务端出错', async () => {
	const error = vi.fn();
	const f = await fixture({}, { logger: { error } });
	const server = serve({ fetch: f.app.fetch, port: 0, hostname: '127.0.0.1' }) as Server;
	try {
		await once(server, 'listening');
		const socket = connect(port(server), '127.0.0.1');
		const seen = once(server, 'request');
		socket.write(
			`POST /api/auth/login HTTP/1.1\r\nHost: x\r\nOrigin: ${origin}\r\nContent-Type: application/json\r\nContent-Length: 99\r\n\r\n{`,
		);
		const [, response] = await seen;
		const closed = once(response, 'close');
		socket.destroy();
		await closed;
		await new Promise((resolve) => setTimeout(resolve, 50));
		expect(error).not.toHaveBeenCalled();
	} finally {
		server.close();
	}
});
