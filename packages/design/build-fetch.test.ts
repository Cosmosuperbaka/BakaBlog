import { once } from 'node:events';
import { createServer } from 'node:http';
import { beforeEach, expect, it, vi } from 'vitest';

beforeEach(() => {
	vi.resetModules();
});

it('小写 HTTPS 代理为空时优先选大写变量，两个协议各走自己的代理', async () => {
	const targets: string[] = [];
	const http = createServer((request, response) => {
		targets.push(`甲 ${request.url}`);
		response.writeHead(502).end();
	});
	const https = createServer();
	const env = process.env;
	async function proxy(server: typeof http, name: string) {
		server.on('connect', (request, socket) => {
			targets.push(`${name} ${request.url}`);
			socket.end('HTTP/1.1 502 Bad Gateway\r\nContent-Length: 0\r\n\r\n');
		});
		server.listen(0, '127.0.0.1');
		await once(server, 'listening');
		const address = server.address();
		if (!address || typeof address === 'string') throw new Error('测试服务没有端口');
		return `http://127.0.0.1:${address.port}`;
	}
	try {
		// 用普通对象保留大小写不同的键，Windows 的原生环境表会合并它们。
		process.env = {
			...env,
			http_proxy: '',
			HTTP_PROXY: await proxy(http, '甲'),
			https_proxy: '',
			HTTPS_PROXY: await proxy(https, '乙'),
		};
		const { buildFetch } = await import('./build-fetch.ts');
		const signal = AbortSignal.timeout(3000);
		expect((await buildFetch('http://example.com/', { signal })).status).toBe(502);
		await expect(buildFetch('https://example.com/', { signal })).rejects.toThrow();
		expect(targets).toEqual(['甲 http://example.com/', '乙 example.com:443']);
	} finally {
		process.env = env;
		http.close();
		https.close();
	}
});

it('本机 CMS 直连，重定向到外部后经过代理，代理失败不改为直连', async () => {
	const targets: string[] = [];
	const server = createServer((request, response) => {
		if (request.url === '/cms') response.end('本机');
		else response.writeHead(302, { location: 'https://example.com/font.ttf' }).end();
	});
	server.on('connect', (request, socket) => {
		targets.push(request.url ?? '');
		socket.end('HTTP/1.1 502 Bad Gateway\r\nContent-Length: 0\r\n\r\n');
	});
	server.listen(0, '127.0.0.1');
	await once(server, 'listening');
	try {
		const address = server.address();
		if (!address || typeof address === 'string') throw new Error('测试服务没有端口');
		const base = `http://127.0.0.1:${address.port}`;
		for (const key of ['http_proxy', 'HTTP_PROXY', 'https_proxy', 'HTTPS_PROXY'])
			vi.stubEnv(key, base);
		vi.stubEnv('NO_PROXY', '*');
		const { buildFetch } = await import('./build-fetch.ts');
		expect(await (await buildFetch(`${base}/cms`)).text()).toBe('本机');
		expect(targets).toEqual([]);
		await expect(
			buildFetch(`${base}/redirect`, { signal: AbortSignal.timeout(3000) }),
		).rejects.toThrow();
		expect(targets).toEqual(['example.com:443']);
	} finally {
		vi.unstubAllEnvs();
		server.closeAllConnections();
		server.close();
	}
});
