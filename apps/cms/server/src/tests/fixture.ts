import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import * as contract from '@bakablog/contract';
import { afterEach, expect } from 'vitest';
import type { z } from 'zod';
import { createApp, type Dependencies } from '../app.ts';
import { hashPassword } from '../password.ts';

const password = '测试用密码';
const hash = hashPassword(password);
export const origin = 'https://example.com';
const releases: (() => void)[] = [];
afterEach(() => {
	for (const release of releases.splice(0)) release();
});

export async function fixture(
	overrides: Partial<Dependencies['config']> = {},
	runtime: Partial<Pick<Dependencies, 'fetch' | 'schedule' | 'logger'>> = {},
) {
	const db = new DatabaseSync(':memory:');
	const mediaDir = mkdtempSync(join(tmpdir(), 'bakablog-'));
	releases.push(() => {
		db.close();
		rmSync(mediaDir, { recursive: true, force: true });
	});
	let time = Date.parse('2026-01-01T00:00:00.000Z');
	let sequence = 0;
	const deps: Dependencies = {
		fetch: async () => {
			throw new Error('测试未配置上游');
		},
		...runtime,
		db,
		mediaDir,
		newId: () => `id-${++sequence}`,
		randomBytes: (n) => Buffer.alloc(n, ++sequence),
		now: () => new Date(time),
		config: { passwordHash: await hash, origin, production: true, ...overrides },
	};
	const app = createApp(deps);
	let cookie = '';
	function request(
		name: contract.RouteName,
		options: {
			params?: Record<string, string>;
			data?: unknown;
			form?: FormData;
			auth?: string;
			origin?: string | null;
			query?: string;
		} = {},
	) {
		const method = contract.routes[name].method;
		const headers = new Headers();
		const credential = options.auth ?? cookie;
		if (credential) {
			if (credential.startsWith('Bearer ')) headers.set('Authorization', credential);
			else headers.set('Cookie', credential);
		}
		if (options.origin !== null && method !== 'GET')
			headers.set('Origin', options.origin ?? origin);
		const init: RequestInit = { method, headers };
		if (options.data !== undefined) {
			headers.set('Content-Type', 'application/json');
			init.body = JSON.stringify(options.data);
		}
		if (options.form) init.body = options.form;
		return app.request(contract.buildPath(name, options.params) + (options.query ?? ''), init);
	}
	async function login() {
		const response = await request('login', { data: { password } });
		expect(response.status).toBe(200);
		const header = response.headers.get('set-cookie') ?? '';
		cookie = header.split(';')[0] ?? '';
		expect(cookie).toMatch(/^__Host-bakablog=/);
		return header;
	}
	async function token(scopes: contract.TokenScope[], expiresAt?: string) {
		return success(
			contract.apiTokenCreatedSchema,
			request('tokenCreate', { data: { name: '发文助手', scopes, expiresAt } }),
			201,
		);
	}
	return {
		app,
		deps,
		db,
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
export const draft = { title: '标题', body: '草稿正文', channel: 'life' } as const;

export function picture(label: number, filename = '图片.gif') {
	const form = new FormData();
	// 合法的单像素 GIF，颜色表的一个分量用来区分内容。
	const bytes = Buffer.from('R0lGODlhAQABAIAAAAAAAP///ywAAAAAAQABAAACAUwAOw==', 'base64');
	bytes[13] = label;
	form.set('file', new Blob([bytes], { type: 'application/octet-stream' }), filename);
	return form;
}
export type Fixture = Awaited<ReturnType<typeof fixture>>;
