import { once } from 'node:events';
import { createServer } from 'node:http';
import { expect, it, vi } from 'vitest';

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
