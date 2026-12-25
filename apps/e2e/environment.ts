import { type ChildProcess, spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { once } from 'node:events';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { createServer as createGateway, request as forward } from 'node:http';
import { type AddressInfo, createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import {
	apiTokenCreatedSchema,
	buildPath,
	mediaListResponseSchema,
	postSchema,
	type RouteName,
	routes,
	siteSettingsSchema,
	type TokenScope,
} from '@bakablog/contract';
import { hashPassword } from '../cms/server/src/password.ts';

const apps = join(import.meta.dirname, '..');
const siteDir = join(apps, 'site');

export interface Environment {
	/** 前台的来源；后台和它共用域名，放在 /cms 下，和线上一样。 */
	site: string;
	cms: string;
	password: string;
	/** 现成的一枚构建用令牌。 */
	token: string;
}

/** 先占住一个空闲的端口，要用时再放开：往哪里转发一开始就得定下来，一分多钟后才真的起服务。 */
async function reserve() {
	const server = createServer().listen(0);
	await once(server, 'listening');
	const { port } = server.address() as AddressInfo;
	async function release() {
		server.close();
		await once(server, 'close');
		return String(port);
	}
	return { port, release };
}

/** 站在前台和后台前面分流：/cms 下的给 CMS，别的给前台，路径都原样转过去。 */
async function openGateway(cmsPort: number, sitePort: number) {
	const server = createGateway((request, response) => {
		const port = /^\/cms(?:[/?]|$)/.test(request.url ?? '') ? cmsPort : sitePort;
		const { method, url: path, headers } = request;
		const upstream = forward({ port, method, path, headers }, (answer) => {
			response.writeHead(answer.statusCode ?? 502, answer.rawHeaders);
			answer.pipe(response);
		});
		upstream.on('error', () => response.destroy());
		response.on('close', () => upstream.destroy());
		request.pipe(upstream);
	}).listen(0);
	await once(server, 'listening');
	return {
		origin: `http://localhost:${(server.address() as AddressInfo).port}`,
		close() {
			server.close();
			server.closeAllConnections();
		},
	};
}

/** 记下子进程说的话，出错时一起报。 */
function listen(child: ChildProcess) {
	const said: string[] = [];
	for (const stream of [child.stdout, child.stderr])
		stream?.on('data', (chunk) => said.push(String(chunk)));
	return () => said.join('');
}

async function run(command: string, cwd: string, env: Record<string, string> = {}) {
	const child = spawn(command, { cwd, env: { ...process.env, ...env }, shell: true });
	const said = listen(child);
	const [code] = await once(child, 'close');
	if (code !== 0) throw new Error(`${command} 没有跑成：\n${said()}`);
}

/** 以站主身份调接口，只用来布置场景；要测的操作都在界面上做。 */
async function owner(cms: string, password: string) {
	let cookie = '';
	async function call(name: RouteName, data?: object, params?: Record<string, string>) {
		const response = await fetch(cms + buildPath(name, params), {
			method: routes[name].method,
			headers: { Origin: new URL(cms).origin, Cookie: cookie, 'Content-Type': 'application/json' },
			...(data && { body: JSON.stringify(data) }),
		});
		if (!response.ok) throw new Error(`${name}：${await response.text()}`);
		cookie ||= response.headers
			.getSetCookie()
			.map((value) => value.split(';')[0])
			.join('; ');
		return response.json();
	}
	await call('login', { password });
	return {
		call,
		async token(name: string, scopes: TokenScope[]) {
			const created = await call('tokenCreate', { name, scopes, expiresAt: null });
			return apiTokenCreatedSchema.parse(created).token;
		},
	};
}

/** 发一篇把正文的写法都用上的文章，版面接不接得住看它。 */
async function publishSampler({ call }: Awaited<ReturnType<typeof owner>>) {
	const file = join(apps, '../packages/markdown/src/render/fixtures/showcase.md');
	const [image] = mediaListResponseSchema.parse(await call('mediaList')).items;
	if (!image) throw new Error('示例内容里没有图片');
	const body = (await readFile(file, 'utf8')).replace(/\/media\/[^/]+\/[\w.]+/gu, image.path);
	const post = await call('postCreate', {
		title: '正文写法样张',
		slug: 'sampler',
		category: '技术',
		body: `“把船停好。”他说完就上了岸，沿着石阶往上走。\n\n${body}`,
	});
	const { id, version } = postSchema.parse(post);
	await call('postPublish', { expectedVersion: version }, { id });
}

/** 按 CMS 里现在的内容构建前台。 */
export function buildSite({ cms, site, token }: Environment) {
	return run('pnpm build', siteDir, { CMS_URL: cms, CMS_TOKEN: token, SITE_URL: site });
}

/** 搭一套真的环境，各条测试共用：临时目录里的 CMS，导入示例内容，再按它构建出前台。 */
export default async function start() {
	const data = await mkdtemp(join(tmpdir(), 'bakablog-e2e-'));
	const cmsPort = await reserve();
	const sitePort = await reserve();
	const gateway = await openGateway(cmsPort.port, sitePort.port);
	const running: ChildProcess[] = [];
	async function stop() {
		gateway.close();
		for (const child of running) {
			if (child.exitCode !== null || child.signalCode !== null) continue;
			child.kill();
			await once(child, 'exit');
		}
		// 前台连着这套临时的 CMS，留着会被当成能部署的产物。
		for (const path of [data, join(siteDir, 'dist')])
			await rm(path, { recursive: true, force: true });
	}
	async function serve(args: string[], cwd: string, env: Record<string, string>, url: string) {
		const child = spawn(process.execPath, args, { cwd, env: { ...process.env, ...env } });
		running.push(child);
		const said = listen(child);
		const deadline = Date.now() + 2 * 60_000;
		while (child.exitCode === null && Date.now() < deadline) {
			const answer = await fetch(url).catch(() => null);
			if (answer?.ok) return;
			await sleep(50);
		}
		throw new Error(`${args.join(' ')} 起不来：\n${said()}`);
	}
	try {
		const password = randomBytes(12).toString('hex');
		const site = gateway.origin;
		const cms = `${site}/cms`;
		await run('pnpm build', join(apps, 'cms/admin'));
		await serve(
			['src/main.ts'],
			join(apps, 'cms/server'),
			{
				NODE_ENV: 'development',
				PORT: await cmsPort.release(),
				CMS_DATA_DIR: data,
				CMS_URL: cms,
				CMS_READER_ORIGIN: site,
				CMS_ADMIN_DIST: join(apps, 'cms/admin/dist'),
				CMS_PASSWORD_HASH: await hashPassword(password),
				CMS_COMMENT_HASH_KEY: randomBytes(32).toString('hex'),
			},
			cms + buildPath('session'),
		);
		const admin = await owner(cms, password);
		const settings = siteSettingsSchema.parse(await admin.call('siteSettingsGet'));
		const { version, ...rest } = settings;
		await admin.call('siteSettingsUpdate', {
			...rest,
			expectedVersion: version,
			commentsEnabled: true,
			friendApplyEnabled: true,
		});
		await run('pnpm seed', siteDir, {
			CMS_URL: cms,
			CMS_TOKEN: await admin.token('导入示例', [
				'content:read',
				'content:write',
				'content:publish',
				'media:write',
			]),
		});
		await publishSampler(admin);
		const environment = {
			cms,
			site,
			password,
			token: await admin.token('布置场景', ['site:build']),
		};
		await buildSite(environment);
		await serve(
			['node_modules/astro/bin/astro.mjs', 'preview', '--port', await sitePort.release()],
			siteDir,
			{},
			site,
		);
		// 测试在别的进程里跑，环境变量会带过去。
		process.env.E2E_ENVIRONMENT = JSON.stringify(environment);
		return stop;
	} catch (error) {
		await stop();
		throw error;
	}
}
