import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it, vi } from 'vitest';
import { createApp } from '../app.ts';
import { configuration } from '../config.ts';
import { failure, fixture } from './fixture.ts';

it('管理页面回退、缓存、安全响应头和保留路径', async () => {
	const f = await fixture();
	const dir = join(f.mediaDir, 'admin');
	mkdirSync(dir);
	writeFileSync(join(dir, 'index.html'), '管理页面');
	writeFileSync(join(dir, 'app-Qwer1234.js'), 'void 0');
	const app = createApp({ ...f.deps, config: { ...f.deps.config, staticDir: dir } });
	for (const url of ['/', '/index.html', '/posts/edit/1']) {
		const res = await app.request(url);
		expect(await res.text()).toBe('管理页面');
		expect(res.headers.get('Cache-Control')).toBe('no-store');
		expect(res.headers.get('Content-Security-Policy')).toContain("script-src 'self'");
	}
	const asset = await app.request('/app-Qwer1234.js');
	expect(asset.headers.get('Cache-Control')).toContain('immutable');
	expect(await asset.text()).toBe('void 0');
	for (const path of ['/api/missing', '/media/missing', '/mcp/missing'])
		await failure(app.request(path), 404, 'not_found');
	await failure(app.request('/..%2fprivate'), 400, 'invalid_input');
	await failure(app.request('/..%5cprivate'), 400, 'invalid_input');
	await failure(f.app.request('/posts/edit/1'), 404, 'not_found');
});
it('内部异常记录请求方法、路由与栈位置，响应不泄露细节', async () => {
	const error = vi.fn();
	// 升级后还开着的旧页面来要旧脚本，不能拿首页顶替；没有登记过的发现地址也一样。
	for (const path of [
		'/app-Old12345.js',
		'/assets/a/b.css',
		'/.well-known/oauth-protected-resource',
	])
		await failure(app.request(path), 404, 'not_found');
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
	const live = { ...base, NODE_ENV: 'production', CMS_ORIGIN: 'https://cms.example.com' };
	const reader = { ...live, CMS_READER_ORIGIN: 'https://example.com' };
	expect(configuration(base, 3000)).toMatchObject({
		origin: 'http://localhost:3000',
		trustedProxyHops: 0,
		commentLimit10m: 3,
		production: false,
		hookOrigins: [],
	});
	// 环境变量里留空等于没填。
	expect(configuration({ ...base, CMS_COMMENT_LIMIT_DAY: '', CMS_ORIGIN: '' }, 80)).toMatchObject({
		origin: 'http://localhost:80',
		commentLimitDay: 20,
	});
	const hooks = 'https://a.example.com, https://b.example.com:8443';
	expect(
		configuration({ ...reader, CMS_TRUSTED_PROXY_HOPS: '1', CMS_DEPLOY_HOOK_ORIGINS: hooks }, 80),
	).toMatchObject({
		trustedProxyHops: 1,
		hookOrigins: ['https://a.example.com', 'https://b.example.com:8443'],
	});
	for (const [env, message] of [
		[{}, 'CMS_PASSWORD_HASH'],
		[{ ...base, NODE_ENV: 'production' }, 'CMS_ORIGIN'],
		[reader, 'CMS_TRUSTED_PROXY_HOPS'],
		[{ ...reader, CMS_TRUSTED_PROXY_HOPS: '0' }, 'CMS_TRUSTED_PROXY_HOPS'],
		[{ ...reader, CMS_TRUSTED_PROXY_HOPS: '一层' }, 'CMS_TRUSTED_PROXY_HOPS'],
		[{ ...live, CMS_DEPLOY_HOOK_ORIGINS: 'https://a.example.com,secret' }, '第 2 项不是网站来源'],
		[{ ...live, CMS_DEPLOY_HOOK_ORIGINS: 'https://a.example.com/secret' }, '第 1 项不是网站来源'],
		[{ ...live, CMS_DEPLOY_HOOK_ORIGINS: 'http://a.example.com' }, '第 1 项要用 https'],
	] as const) {
		expect(() => configuration(env, 80)).toThrow(message);
		expect(() => configuration(env, 80)).not.toThrow('secret');
	}
});
