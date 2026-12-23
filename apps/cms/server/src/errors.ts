import type { ErrorCode } from '@bakablog/contract';
import type { z } from 'zod';
import type { Dependencies } from './deps.ts';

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
	readonly version?: number;
	/** 过多少秒再来，随 429 一起告诉对方。 */
	retryAfter?: number;
	constructor(code: ErrorCode, message: string, fields?: Record<string, string>, version?: number) {
		super(message);
		this.code = code;
		if (fields) this.fields = fields;
		if (version !== undefined) this.version = version;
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

/** 按打开时的序号写入：序号对不上说明别处先改过，把最新的序号一起告诉对方。 */
export function checkVersion(
	item: { version: number },
	expectedVersion: number,
	message = '已在别处修改，请重新载入',
) {
	if (item.version !== expectedVersion)
		throw new ApiError('conflict', message, undefined, item.version);
}

export function missing(): never {
	throw new ApiError('not_found', '找不到指定的资源');
}

export function report(deps: Dependencies, error: unknown, method: string, path: string) {
	// 仅取栈帧中的文件与行号。异常消息、请求参数和上游响应可能含有密钥。
	const location =
		error instanceof Error
			? error.stack
					?.split('\n')
					.filter((line) => /^\s+at /.test(line))
					.map((line) => line.match(/([\w.-]+\.[cm]?[jt]s:\d+:\d+)\)?$/)?.[1])
					.filter(Boolean)
					.slice(0, 4)
					.join(' ← ')
			: undefined;
	// 系统异常码与 SQLite 数字错误码可区分不可写、磁盘满等故障。
	const systemCode =
		error instanceof Error &&
		'code' in error &&
		typeof error.code === 'string' &&
		/^(?:E[A-Z0-9_]{1,40}|ERR_[A-Z0-9_]{1,40})$/.test(error.code)
			? error.code
			: undefined;
	const sqliteCode =
		error instanceof Error && 'errcode' in error && typeof error.errcode === 'number'
			? error.errcode
			: undefined;
	const cause = systemCode
		? [systemCode, sqliteCode].filter((value) => value !== undefined).join('/')
		: error instanceof TypeError
			? 'TypeError'
			: error instanceof RangeError
				? 'RangeError'
				: 'Error';
	(deps.logger ?? console).error({ method, path, cause, location: location || '未知位置' });
}
export function problemBody(problem: ApiError) {
	return {
		error: {
			code: problem.code,
			message: problem.message,
			...(problem.version !== undefined && { version: problem.version }),
			...(problem.fields && { fields: problem.fields }),
		},
	};
}
