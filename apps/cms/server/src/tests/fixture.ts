import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { crc32, deflateSync } from 'node:zlib';
import * as contract from '@bakablog/contract';
import { afterEach, expect } from 'vitest';
import type { z } from 'zod';
import { createApp, type Dependencies } from '../app.ts';
import { hashPassword } from '../password.ts';

const password = '测试用密码';
// 每条测试都要登录，用省事的代价算。
export const cheap = { N: 2 ** 10, r: 8, p: 1 };
const hash = hashPassword(password, cheap);
export const readerOrigin = 'https://blog.example.com';
export const commentHashKey = '09'.repeat(32);
export const origin = 'https://example.com';
/** 读者的页面会提交的几个接口，来源是前台。 */
const fromReader = ['commentSubmit', 'friendApply', 'visitStart', 'visitProgress'];
const releases: (() => Promise<void>)[] = [];
afterEach(async () => {
	for (const release of releases.splice(0)) await release();
});

export async function fixture(
	overrides: Partial<Dependencies['config']> = {},
	runtime: Partial<Pick<Dependencies, 'fetch' | 'schedule' | 'logger'>> = {},
) {
	const dir = mkdtempSync(join(tmpdir(), 'bakablog-'));
	const mediaDir = join(dir, 'media');
	const dbPath = join(dir, 'cms.sqlite');
	let db = new DatabaseSync(dbPath);
	let time = Date.parse('2026-01-01T00:00:00.000Z');
	const timers = new Map<() => Promise<void>, number>();
	let sequence = 0;
	const deps: Dependencies = {
		fetch: async () => {
			throw new Error('测试未配置上游');
		},
		schedule: (action, delay) => {
			timers.set(action, time + delay);
			return () => {
				timers.delete(action);
			};
		},
		...runtime,
		db,
		mediaDir,
		newId: () => `id-${++sequence}`,
		randomBytes: (n) => Buffer.alloc(n, ++sequence),
		now: () => new Date(time),
		config: {
			passwordHash: await hash,
			url: origin,
			readerOrigin,
			commentHashKey,
			production: true,
			...overrides,
		},
	};
	let app = createApp(deps);
	releases.push(async () => {
		await app.close();
		db.close();
		rmSync(dir, { recursive: true, force: true });
	});
	let cookie = '';
	/** 不关心并发的用例，保存设置时替它填上当前的序号，读到的整份设置也能原样交回来。 */
	function versioned(name: contract.RouteName, data: unknown) {
		const table = {
			siteSettingsUpdate: 'settings',
			writingGuideUpdate: 'writing_guide',
			deploySettingsUpdate: 'deploy_settings',
		}[name as string];
		if (!table) return data;
		const { version: _version, ...input } = data as { version?: number };
		const row = db.prepare(`SELECT data->>'version' AS version FROM ${table}`).get();
		return { expectedVersion: row?.version, ...input };
	}
	function request(
		name: contract.RouteName,
		options: {
			params?: Record<string, string>;
			data?: unknown;
			form?: FormData;
			auth?: string;
			origin?: string | null;
			query?: string;
			headers?: Record<string, string>;
			peer?: string;
			forwarded?: string;
		} = {},
	) {
		const method = contract.routes[name].method;
		const headers = new Headers(options.headers);
		const credential = options.auth ?? cookie;
		if (credential) {
			if (credential.startsWith('Bearer ')) headers.set('Authorization', credential);
			else headers.set('Cookie', credential);
		}
		if (options.origin !== null && method !== 'GET')
			headers.set('Origin', options.origin ?? (fromReader.includes(name) ? readerOrigin : origin));
		if (options.forwarded) headers.set('X-Forwarded-For', options.forwarded);
		const init: RequestInit = { method, headers };
		if (options.data !== undefined) {
			headers.set(
				'Content-Type',
				options.headers?.['Content-Type'] ??
					(name.startsWith('visit') ? 'text/plain;charset=UTF-8' : 'application/json'),
			);
			init.body = JSON.stringify(versioned(name, options.data));
		}
		if (options.form) init.body = options.form;
		const { pathname } = new URL(deps.config.url + contract.buildPath(name, options.params));
		return app.request(pathname + (options.query ?? ''), init, {
			incoming: { socket: { remoteAddress: options.peer ?? '192.0.2.1' } },
		});
	}
	async function login() {
		const response = await request('login', { data: { password } });
		expect(response.status).toBe(200);
		const header = response.headers.get('set-cookie') ?? '';
		cookie = header.split(';')[0] ?? '';
		expect(cookie).toMatch(/^__Host-bakablog=/);
		return header;
	}
	async function token(scopes: contract.TokenScope[], expiresAt?: string, name = '发文助手') {
		return success(
			contract.apiTokenCreatedSchema,
			request('tokenCreate', { data: { name, scopes, expiresAt } }),
			201,
		);
	}
	return {
		get app() {
			return app;
		},
		deps,
		get db() {
			return db;
		},
		async restart({ abrupt = false } = {}) {
			// 异常退出会丢失所有内存定时器，只有已提交的 SQLite 状态可用于恢复。
			if (abrupt) timers.clear();
			else await app.close();
			db.close();
			db = new DatabaseSync(dbPath);
			deps.db = db;
			app = createApp(deps);
		},
		async advance(ms: number) {
			const until = time + ms;
			for (;;) {
				const next = [...timers].sort((a, b) => a[1] - b[1])[0];
				if (!next || next[1] > until) break;
				timers.delete(next[0]);
				time = Math.max(time, next[1]);
				await next[0]();
			}
			time = until;
		},
		mediaDir,
		request,
		login,
		token,
		tick: (ms = 1000) => {
			time += ms;
		},
	};
}

export async function success<S extends z.ZodType>(
	schema: S,
	pending: Response | Promise<Response>,
	status = 200,
): Promise<z.output<S>> {
	const res = await pending;
	const value: unknown = await res.json();
	expect(res.status, JSON.stringify(value)).toBe(status);
	return schema.parse(value);
}
export async function failure(
	pending: Response | Promise<Response>,
	status: number,
	code: contract.ErrorCode,
) {
	const res = await pending;
	expect(res.status).toBe(status);
	const { error } = contract.errorResponseSchema.parse(await res.json());
	expect(error.code).toBe(code);
	return error;
}
export const draft = { title: '标题', body: '草稿正文', category: '生活' } as const;

export function picture(label: number, filename = '图片.gif') {
	const form = new FormData();
	// 合法的单像素 GIF，颜色表的一个分量用来区分内容。
	const bytes = Buffer.from('R0lGODlhAQABAIAAAAAAAP///ywAAAAAAQABAAACAUwAOw==', 'base64');
	bytes[13] = label;
	form.set('file', new Blob([bytes], { type: 'application/octet-stream' }), filename);
	return form;
}
export type Fixture = Awaited<ReturnType<typeof fixture>>;

// 1 位灰度、全黑，既能完整解码，又能用不到 10 KiB 的文件覆盖像素边界。
export function monochromePng(width = 8001, height = 8000) {
	function chunk(type: string, data: Buffer) {
		const result = Buffer.alloc(12 + data.length);
		result.writeUInt32BE(data.length);
		result.write(type, 4);
		data.copy(result, 8);
		result.writeUInt32BE(crc32(result.subarray(4, -4)), result.length - 4);
		return result;
	}
	const header = Buffer.alloc(13);
	header.writeUInt32BE(width);
	header.writeUInt32BE(height, 4);
	header[8] = 1;
	const rows = Buffer.alloc((1 + Math.ceil(width / 8)) * height);
	return Buffer.concat([
		Buffer.from('89504e470d0a1a0a', 'hex'),
		chunk('IHDR', header),
		chunk('IDAT', deflateSync(rows)),
		chunk('IEND', Buffer.alloc(0)),
	]);
}
