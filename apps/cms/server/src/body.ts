import type { Context } from 'hono';
import { ApiError } from './errors.ts';

// 即使未提供 Content-Length，也在读取过程中执行上限。
export async function readBytes(c: Context, limit: number) {
	const tooLarge = () => new ApiError('payload_too_large', '请求内容超过大小限制');
	if (Number(c.req.header('Content-Length')) > limit) throw tooLarge();
	const reader = c.req.raw.body?.getReader();
	if (!reader) return Buffer.alloc(0);
	const chunks: Uint8Array[] = [];
	let size = 0;
	try {
		for (;;) {
			const part = await reader.read();
			if (part.done) break;
			size += part.value.length;
			if (size > limit) {
				// 释放读取锁后由 HTTP 适配器清理剩余请求流。
				throw tooLarge();
			}
			chunks.push(part.value);
		}
	} finally {
		reader.releaseLock();
	}
	return Buffer.concat(chunks, size);
}
