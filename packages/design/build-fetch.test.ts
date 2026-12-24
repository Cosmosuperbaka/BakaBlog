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
		response.writeHead(403).end();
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
		expect((await buildFetch('http://example.com/', { signal })).status).toBe(403);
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

it('断线与服务器一时出错时再试；一直出错就交出最后的回应，改数据的请求只发一次', async () => {
	const seen: string[] = [];
	const server = createServer((request, response) => {
		const { url = '', method } = request;
		seen.push(`${method} ${url}`);
		const times = seen.filter((item) => item.endsWith(url)).length;
		if (url === '/drop' && times === 1) request.socket.destroy();
		else if (url === '/busy' && times === 1) response.writeHead(503).end();
		else if (url === '/down') response.writeHead(500).end('坏了');
		else response.end('好了');
	});
	server.listen(0, '127.0.0.1');
	await once(server, 'listening');
	try {
		const address = server.address();
		if (!address || typeof address === 'string') throw new Error('测试服务没有端口');
		const { downloader } = await import('./build-fetch.ts');
		const get = async (path: string, init?: RequestInit) => {
			seen.length = 0;
			const response = await downloader(1)(`http://127.0.0.1:${address.port}${path}`, init);
			return [response.status, await response.text(), seen.length];
		};
		expect(await get('/drop')).toEqual([200, '好了', 2]);
		expect(await get('/busy')).toEqual([200, '好了', 2]);
		expect(await get('/down')).toEqual([500, '坏了', 4]);
		expect(await get('/down', { method: 'POST' })).toEqual([500, '坏了', 1]);
	} finally {
		server.closeAllConnections();
		server.close();
	}
});
