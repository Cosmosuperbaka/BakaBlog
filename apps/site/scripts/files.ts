import { createHash, randomUUID } from 'node:crypto';
import { mkdirSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';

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
export function save(path: string, data: string | Buffer) {
	mkdirSync(dirname(path), { recursive: true });
	const temporary = `${path}.${randomUUID()}.tmp`;
	try {
		writeFileSync(temporary, data);
		renameSync(temporary, path);
	} finally {
		rmSync(temporary, { force: true });
	}
}
