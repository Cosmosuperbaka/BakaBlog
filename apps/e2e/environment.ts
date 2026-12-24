import { type ChildProcess, spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { once } from 'node:events';
import { mkdtemp, rm } from 'node:fs/promises';
import { type AddressInfo, createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import {
	apiTokenCreatedSchema,
	buildPath,
	type RouteName,
	routes,
	siteSettingsSchema,
	type TokenScope,
} from '@bakablog/contract';
import { hashPassword } from '../cms/server/src/password.ts';

const apps = join(import.meta.dirname, '..');
const siteDir = join(apps, 'site');

export interface Environment {
	/** 后台与前台各自的来源。 */
	cms: string;
	site: string;
	password: string;
	/** 现成的一枚构建用令牌。 */
	token: string;
}

async function freePort() {
	const server = createServer().listen(0);
	await once(server, 'listening');
	const { port } = server.address() as AddressInfo;
	server.close();
	return port;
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
	async function call(name: RouteName, data?: object) {
		const response = await fetch(cms + buildPath(name), {
			method: routes[name].method,
			headers: { Origin: cms, Cookie: cookie, 'Content-Type': 'application/json' },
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

/** 按 CMS 里现在的内容构建前台。 */
export function buildSite({ cms, site, token }: Environment) {
	return run('pnpm build', siteDir, { CMS_URL: cms, CMS_TOKEN: token, SITE_URL: site });
}

/** 搭一套真的环境，各条测试共用：临时目录里的 CMS，导入示例内容，再按它构建出前台。 */
export default async function start() {
	const data = await mkdtemp(join(tmpdir(), 'bakablog-e2e-'));
	const running: ChildProcess[] = [];
	async function stop() {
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
		const deadline = Date.now() + 30_000;
		while (child.exitCode === null && Date.now() < deadline) {
			const answer = await fetch(url).catch(() => null);
			if (answer?.ok) return;
			await sleep(50);
		}
		throw new Error(`${args.join(' ')} 起不来：\n${said()}`);
	}
	try {
		const password = randomBytes(12).toString('hex');
		const cms = `http://localhost:${await freePort()}`;
		const site = `http://localhost:${await freePort()}`;
		await run('pnpm build', join(apps, 'cms/admin'));
		await serve(
			['src/main.ts'],
			join(apps, 'cms/server'),
			{
				NODE_ENV: 'development',
				PORT: new URL(cms).port,
				CMS_DATA_DIR: data,
				CMS_ORIGIN: cms,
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
		const environment = {
			cms,
			site,
			password,
			token: await admin.token('布置场景', ['site:build']),
		};
		await buildSite(environment);
		await serve(
			['node_modules/astro/bin/astro.mjs', 'preview', '--port', new URL(site).port],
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
