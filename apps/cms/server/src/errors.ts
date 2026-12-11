import type { ErrorCode } from '@bakablog/contract';
import type { z } from 'zod';

export const statusCodes = {
	unauthenticated: 401,
	forbidden: 403,
	not_found: 404,
	invalid_input: 400,
	conflict: 409,
	payload_too_large: 413,
	rate_limited: 429,
	upstream_failed: 502,
	internal: 500,
} as const satisfies Record<ErrorCode, number>;

export class ApiError extends Error {
	readonly code: ErrorCode;
	readonly fields?: Record<string, string>;
	constructor(code: ErrorCode, message: string, fields?: Record<string, string>) {
		super(message);
		this.code = code;
		if (fields) this.fields = fields;
	}
}

export function invalid(field: string, message: string): never {
	throw new ApiError('invalid_input', message, { [field]: message });
}

export function parseInput<S extends z.ZodType>(schema: S, value: unknown): z.output<S> {
	const result = schema.safeParse(value);
	if (result.success) return result.data;
	const fields: Record<string, string> = Object.create(null);
	for (const issue of result.error.issues) {
		if (issue.code === 'unrecognized_keys') {
			for (const key of issue.keys) fields[[...issue.path, key].join('.')] = '未知字段';
		} else {
			fields[issue.path.join('.') || '$'] = issue.message;
		}
	}
	throw new ApiError('invalid_input', '请求参数有误', fields);
}

export function missing(): never {
	throw new ApiError('not_found', '找不到指定的资源');
}
