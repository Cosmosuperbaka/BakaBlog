import {
	type CommentSubmit,
	commentReceivedSchema,
	commentSubmitSchema,
	errorResponseSchema,
	routes,
} from '@bakablog/contract';

export type SubmitResult =
	| { status: 'success' | 'rate-limited' | 'closed' | 'network' }
	| { status: 'invalid'; field: keyof CommentSubmit | null };

function invalid(key: unknown): SubmitResult {
	const field = commentSubmitSchema.keyof().safeParse(key);
	return { status: 'invalid', field: field.success ? field.data : null };
}

export async function submitComment(
	endpoint: string | null,
	input: CommentSubmit,
	request: typeof fetch = fetch,
): Promise<SubmitResult> {
	if (!endpoint) return { status: 'closed' };
	const validation = commentSubmitSchema.safeParse({
		...input,
		website: input.website === '' ? null : input.website,
	});
	if (!validation.success) return invalid(validation.error.issues[0]?.path[0]);
	try {
		const response = await request(endpoint, {
			method: routes.commentSubmit.method,
			credentials: 'omit',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify(validation.data),
		});
		if (response.status === 429) return { status: 'rate-limited' };
		if (response.status === 403) return { status: 'closed' };
		if (response.status === 404) return input.parentId ? invalid('parentId') : { status: 'closed' };
		if (response.status === 413) return invalid('body');
		const result: unknown = await response.json();
		if (response.ok && commentReceivedSchema.safeParse(result).success)
			return { status: 'success' };
		const failure = errorResponseSchema.safeParse(result);
		if (failure.success && failure.data.error.code === 'invalid_input')
			return invalid(Object.keys(failure.data.error.fields ?? {})[0]);
	} catch {
		return { status: 'network' };
	}
	return { status: 'network' };
}
