import { createHash, randomUUID } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { mkdir, open, rename, rm, stat, truncate, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { buildFetch } from '../build-fetch.ts';
import { type Face, faces } from './faces.ts';

export const defaultCache = join(import.meta.dirname, '../.cache');
export function sourcePath(face: Face, cacheDir: string) {
	return face.downloadUrl
		? join(cacheDir, 'sources', face.source)
		: join(import.meta.dirname, 'vendor', face.source);
}
export function digest(bytes: Buffer | string) {
	return createHash('sha256').update(bytes).digest('hex');
}
export function isMissing(error: unknown) {
	return (error as NodeJS.ErrnoException)?.code === 'ENOENT';
}
/** 目标正被另一个进程读着或换着时，Windows 用这几种错误拒绝改名。 */
const busy = new Set(['EPERM', 'EACCES', 'EBUSY']);

/**
 * 同目录内一次改名发布，失败只清理本次调用创建的文件。
 * 前台与管理界面会同时构建、共用缓存，目标被占着就隔一小会儿再试，一秒多还不行才报错。
 */
export async function atomicFile(
	path: string,
	write: (temporary: string) => Promise<unknown>,
	{ replace = rename, wait = sleep as (ms: number) => Promise<unknown> } = {},
) {
	const temporary = `${path}.${randomUUID()}.tmp`;
	try {
		await write(temporary);
		for (let delay = 20; ; delay *= 2) {
			try {
				await replace(temporary, path);
				return;
			} catch (error) {
				if (delay > 640 || !busy.has(String((error as NodeJS.ErrnoException)?.code))) throw error;
			}
			await wait(delay);
		}
	} finally {
		await rm(temporary, { force: true });
	}
}

function mismatch(face: Face, actual: string) {
	return new Error(`${face.source} SHA-256 校验失败，期望 ${face.sha256}，实际 ${actual}`);
}

async function fileDigest(path: string) {
	const hash = createHash('sha256');
	for await (const chunk of createReadStream(path)) hash.update(chunk);
	return hash.digest('hex');
}

const idleTimeout = 30_000;
const totalTimeout = 20 * 60_000;
const maxRetries = 5;

async function waitToRetry(ms: number, signal: AbortSignal) {
	signal.throwIfAborted();
	const { promise, resolve } = Promise.withResolvers<void>();
	const wake = () => resolve();
	const timer = setTimeout(wake, ms);
	signal.addEventListener('abort', wake, { once: true });
	try {
		await promise;
		signal.throwIfAborted();
	} finally {
		clearTimeout(timer);
		signal.removeEventListener('abort', wake);
	}
}

function readRange(response: Response, offset: number) {
	const match = /^bytes (\d+)-(\d+)\/(\d+|\*)$/i.exec(response.headers.get('content-range') ?? '');
	if (!offset || !match || Number(match[1]) !== offset) return;
	const end = Number(match[2]);
	const total = match[3] === '*' ? undefined : Number(match[3]);
	if (!Number.isSafeInteger(end) || end < offset) return;
	if (total !== undefined && (!Number.isSafeInteger(total) || total <= end)) return;
	return { end, total };
}

async function* readChunks(
	body: NonNullable<Response['body']>,
	signal: AbortSignal,
	startIdleTimer: () => ReturnType<typeof setTimeout>,
) {
	const reader = body.getReader();
	const cancel = () => {
		void reader.cancel().catch(() => {});
	};
	signal.addEventListener('abort', cancel, { once: true });
	try {
		for (;;) {
			signal.throwIfAborted();
			const timer = startIdleTimer();
			let chunk: Awaited<ReturnType<typeof reader.read>>;
			try {
				do {
					chunk = await reader.read();
				} while (!chunk.done && chunk.value.byteLength === 0);
			} finally {
				clearTimeout(timer);
			}
			signal.throwIfAborted();
			if (chunk.done) return;
			yield chunk.value;
		}
	} finally {
		signal.removeEventListener('abort', cancel);
		reader.releaseLock();
	}
}

async function downloadAttempt(
	temporary: string,
	url: string,
	fetcher: typeof fetch,
	deadline: AbortSignal,
) {
	const { size: offset } = await stat(temporary);
	const idle = new AbortController();
	const signal = AbortSignal.any([deadline, idle.signal]);
	const startIdleTimer = () =>
		setTimeout(() => idle.abort(new Error('下载空闲超时（30 秒）')), idleTimeout);
	const headers = new Headers({ 'accept-encoding': 'identity' });
	if (offset) headers.set('range', `bytes=${offset}-`);
	let body: Response['body'] = null;
	let discardPartial = false;
	const timer = startIdleTimer();
	try {
		const response = await fetcher(url, { headers, signal });
		clearTimeout(timer);
		body = response.body;
		signal.throwIfAborted();
		const encoding = response.headers.get('content-encoding')?.toLowerCase();
		const encoded = Boolean(encoding && encoding !== 'identity');
		const range = response.status === 206 && !encoded ? readRange(response, offset) : undefined;
		if ((response.status === 206 && !range) || (response.status === 416 && offset)) {
			discardPartial = true;
			throw new Error(`HTTP ${response.status} 的响应无法续传`);
		}
		if (!body || (response.status !== 200 && !range)) {
			throw new Error(`HTTP ${response.status} ${response.statusText}`.trimEnd());
		}
		const file = await open(temporary, range ? 'a' : 'w');
		try {
			// fetch 会解码响应。只有与 Range 共用同一字节坐标的部分才能保留。
			discardPartial = encoded;
			await file.writeFile(readChunks(body, signal, startIdleTimer));
		} finally {
			await file.close();
		}
		if (range) {
			const { size } = await stat(temporary);
			discardPartial = size > range.end + 1;
			if (size !== range.end + 1 || (range.total !== undefined && size < range.total)) {
				throw new Error('HTTP 206 的响应未按声明范围传完文件');
			}
		}
	} catch (cause) {
		if (discardPartial) await truncate(temporary, 0);
		signal.throwIfAborted();
		throw cause;
	} finally {
		clearTimeout(timer);
		void body?.cancel().catch(() => {});
	}
}

// 同一进程的并发构建共享校验和下载，避免 Windows 同时替换同一个目标文件。
const pending = new Map<string, Promise<void>>();
export function ensureSource(face: Face, cacheDir: string, fetcher: typeof fetch = buildFetch) {
	const key = `${resolve(sourcePath(face, cacheDir))}:${face.sha256}`;
	let task = pending.get(key);
	if (!task) {
		task = verifyOrDownload(face, cacheDir, fetcher).finally(() => pending.delete(key));
		pending.set(key, task);
	}
	return task;
}

async function verifyOrDownload(face: Face, cacheDir: string, fetcher: typeof fetch) {
	const path = sourcePath(face, cacheDir);
	try {
		const actual = await fileDigest(path);
		if (actual === face.sha256) return;
		if (!face.downloadUrl) throw mismatch(face, actual);
	} catch (error) {
		if (!isMissing(error) || !face.downloadUrl) throw error;
	}
	const url = face.downloadUrl;
	if (!url) throw new Error(`缺少随仓库分发的字体 ${face.source}`);
	const deadline = new AbortController();
	const signal = deadline.signal;
	const timer = setTimeout(() => deadline.abort(new Error('下载总超时（20 分钟）')), totalTimeout);
	let attempts = 0;
	try {
		await mkdir(dirname(path), { recursive: true });
		await atomicFile(path, async (temporary) => {
			await writeFile(temporary, '', { flag: 'wx' });
			let retries = 0;
			let checksumRetried = false;
			for (;;) {
				signal.throwIfAborted();
				attempts++;
				try {
					await downloadAttempt(temporary, url, fetcher, signal);
				} catch (cause) {
					signal.throwIfAborted();
					if (retries === maxRetries) throw cause;
					await waitToRetry(1000 * 2 ** retries, signal);
					retries++;
					continue;
				}
				const actual = await fileDigest(temporary);
				signal.throwIfAborted();
				if (actual === face.sha256) return;
				if (checksumRetried) throw mismatch(face, actual);
				checksumRetried = true;
				await truncate(temporary, 0);
			}
		});
	} catch (cause) {
		const reason = cause instanceof Error ? cause.message : String(cause);
		const detail =
			cause instanceof Error && cause.cause instanceof Error ? `（${cause.cause.message}）` : '';
		throw new Error(`获取 ${face.source} 失败，已尝试 ${attempts} 次：${reason}${detail}`, {
			cause,
		});
	} finally {
		clearTimeout(timer);
	}
}
export async function ensureSources(options: { cacheDir?: string; fetch?: typeof fetch } = {}) {
	for (const face of faces)
		await ensureSource(face, options.cacheDir ?? defaultCache, options.fetch);
}
