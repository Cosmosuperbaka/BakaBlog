import { createHash } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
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

export function save(path: string, data: string | Buffer) {
	mkdirSync(dirname(path), { recursive: true });
	writeFileSync(path, data);
}
