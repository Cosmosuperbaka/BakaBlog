import { createHash } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { atomicFile } from '@bakablog/design/atomic-file';

export function digest(input: Buffer | string) {
	return createHash('sha256').update(input).digest('hex');
}

export const cache = join(import.meta.dirname, '../.cache');
export const output = join(cache, 'public');
export const dist = join(import.meta.dirname, '../dist');

export function builtFile(url: string) {
	return join(dist, decodeURIComponent(url), url.endsWith('/') ? 'index.html' : '');
}

/** 写完整了才换上正式的文件名。缓存只看文件在不在，写到一半的不能留下来冒充。 */
export async function save(path: string, data: string | Buffer) {
	await mkdir(dirname(path), { recursive: true });
	await atomicFile(path, (temporary) => writeFile(temporary, data));
}
