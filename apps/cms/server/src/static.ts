import { readFile, realpath, stat } from 'node:fs/promises';
import { isAbsolute, relative, resolve, sep } from 'node:path';
import type { Context } from 'hono';
import { getMimeType } from 'hono/utils/mime';
import { invalid, missing } from './errors.ts';

/** 管理界面的静态文件。base 是后台在域名下的那段路径，独占域名时是空的。 */
export function adminFiles(directory: string, base: string) {
	const root = resolve(directory);
	/** 构建时不知道会放在哪里，入口页里都是相对地址，在深一层的页面里会指错；发出去时写成完整的路径，也告诉界面自己在哪。 */
	const placed = (html: string) =>
		html
			.replace('<html', `<html data-base="${base}"`)
			.replace(/(\s(?:href|src)=")\.\//g, `$1${base}/`);
	async function file(path: string) {
		try {
			const target = await realpath(resolve(root, path));
			const rel = relative(await realpath(root), target);
			if (rel === '..' || rel.startsWith(`..${sep}`) || isAbsolute(rel))
				invalid('path', '资源路径无效');
			return (await stat(target)).isFile() ? target : null;
		} catch (error) {
			if (
				error instanceof Error &&
				'code' in error &&
				['ENOENT', 'ENOTDIR', 'ENAMETOOLONG'].includes(String(error.code))
			)
				return null;
			throw error;
		}
	}
	return async (c: Context) => {
		let path: string;
		try {
			path = decodeURIComponent(new URL(c.req.url).pathname.slice(base.length));
		} catch {
			return invalid('path', '资源路径无效');
		}
		if (/^\/(?:api|media|mcp|\.well-known)(?:\/|$)/.test(path)) return missing();
		if (path.startsWith('//')) invalid('path', '资源路径无效');
		const parts = path.slice(1).split('/');
		if (
			parts.some(
				(p) =>
					p === '.' ||
					p === '..' ||
					/[\\:\p{Cc}]/u.test(p) ||
					/[. ]$/.test(p) ||
					/^(?:con|prn|aux|nul|com\d|lpt\d)(?:\.|$)/i.test(p),
			)
		)
			invalid('path', '资源路径无效');
		// 带扩展名的找不到就是没有：升级后还开着的旧页面来要旧脚本，回首页只会让它报看不懂的错。
		const page = !/\.\w+$/.test(path);
		const index = await file('index.html');
		const target = (await file(parts.join(sep))) ?? (page ? index : null) ?? missing();
		const immutable = /[-.][A-Za-z0-9_-]{8,}\.(?:js|css|woff2?|png|svg|webp)$/i.test(target);
		const content = await readFile(target);
		return new Response(target === index ? placed(content.toString()) : content, {
			headers: {
				'Content-Type': getMimeType(target) ?? 'application/octet-stream',
				'Cache-Control': immutable ? 'public, max-age=31536000, immutable' : 'no-store',
				'Content-Security-Policy':
					"default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self'; font-src 'self'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'",
				'X-Content-Type-Options': 'nosniff',
				'Referrer-Policy': 'no-referrer',
				'X-Frame-Options': 'DENY',
			},
		});
	};
}
