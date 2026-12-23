import type { Context } from 'hono';
import { z } from 'zod';
import { ApiError, invalid, parseInput } from './errors.ts';

export const noQuery = z.strictObject({});

export function query<S extends z.ZodType>(schema: S, c: Context): z.output<S> {
	const values: Record<string, string> = Object.create(null);
	for (const [key, value] of new URL(c.req.url).searchParams) {
		if (Object.hasOwn(values, key)) invalid(key, '查询参数不能重复');
		values[key] = value;
	}
	return parseInput(schema, values);
}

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
	} catch (error) {
		// 对方传到一半断开了，没有人在等答复，不算服务端出错，不记日志。
		if (c.req.raw.signal.aborted) throw new ApiError('invalid_input', '请求没有传完');
		throw error;
	} finally {
		reader.releaseLock();
	}
	return Buffer.concat(chunks, size);
}
