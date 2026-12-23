import {
	commentSubmitSchema,
	errorResponseSchema,
	friendApplySchema,
	routes,
	submissionReceivedSchema,
} from '@bakablog/contract';

/** 读者能提交的两种内容；两者的回执、限流与错误写法都一样。 */
const kinds = {
	comment: { schema: commentSubmitSchema, method: routes.commentSubmit.method },
	friend: { schema: friendApplySchema, method: routes.friendApply.method },
} as const;
export type SubmitKind = keyof typeof kinds;

export type SubmitResult =
	| { status: 'success' | 'rate-limited' | 'closed' | 'too-large' | 'server' | 'network' }
	/** 没通过检查的各栏，按表单里的次序；说不清是哪一栏时为空。 */
	| { status: 'invalid'; fields: string[] };

export async function submit(
	kind: SubmitKind,
	endpoint: string | null,
	input: Record<string, unknown>,
	request: typeof fetch = fetch,
): Promise<SubmitResult> {
	if (!endpoint) return { status: 'closed' };
	const { schema, method } = kinds[kind];
	const invalid = (keys: unknown[]): SubmitResult => ({
		status: 'invalid',
		fields: Object.keys(schema.shape).filter((key) => keys.includes(key)),
	});
	const checked = schema.safeParse(input);
	if (!checked.success) return invalid(checked.error.issues.map(({ path }) => path[0]));
	try {
		const response = await request(endpoint, {
			method,
			credentials: 'omit',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify(checked.data),
		});
		if (response.status === 429) return { status: 'rate-limited' };
		if (response.status === 403) return { status: 'closed' };
		if (response.status === 404)
			return input.parentId ? invalid(['parentId']) : { status: 'closed' };
		if (response.status === 413) return { status: 'too-large' };
		// 网关给的错误页多半不是 JSON，先看状态码。
		if (response.status >= 500) return { status: 'server' };
		const result: unknown = await response.json();
		if (response.ok && submissionReceivedSchema.safeParse(result).success)
			return { status: 'success' };
		const failure = errorResponseSchema.safeParse(result);
		if (failure.success && failure.data.error.code === 'invalid_input')
			return invalid(Object.keys(failure.data.error.fields ?? {}));
	} catch {
		return { status: 'network' };
	}
	return { status: 'network' };
}
