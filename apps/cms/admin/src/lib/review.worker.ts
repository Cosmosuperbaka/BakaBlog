/** 通读正文的线程：解析长文要几十毫秒，放在主线程会卡住输入。 */
import { lintBody, lintPost } from '@bakablog/markdown/lint';
import { readBody } from '@bakablog/markdown/reading';
import type { ReviewRequest, ReviewResult } from './review.svelte.ts';
import { serve } from './serve.worker.ts';

serve<ReviewRequest, ReviewResult>(({ body, post, context }) => {
	const reading = readBody(body);
	const issues = !context
		? []
		: post
			? lintPost(post, reading, context)
			: lintBody(reading, context);
	return { stats: reading.stats, sections: reading.sections, issues };
});
