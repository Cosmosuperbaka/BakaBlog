import type { LintIssue, TextStats } from '@bakablog/contract';
import type { LintContext, LintInput } from '@bakablog/markdown/lint';
import type { Section } from '@bakablog/markdown/reading';
import { onDestroy } from 'svelte';
import { LatestWorker } from './latest-worker.ts';

export interface ReviewRequest {
	body: string;
	/** 文章里除正文以外要检查的部分；关于页没有。 */
	post?: LintInput;
	/** 站内的图片与文章还没读到时不给，先只数字数、列大纲。 */
	context?: LintContext | undefined;
}
export interface ReviewResult {
	stats: TextStats;
	sections: Section[];
	issues: LintIssue[];
}

/** 停笔这么久再算。 */
const pause = 300;

/** 正文的字数、大纲与即时检查，跟着内容更新。在组件初始化时创建。 */
export class Review {
	stats = $state.raw<TextStats>({ words: 0, readingMinutes: 1, images: 0 });
	sections = $state.raw<Section[]>([]);
	issues = $state.raw<LintIssue[]>([]);
	/** 没能算出来的原因；下次改动时再试。 */
	error = $state('');

	constructor(request: () => ReviewRequest) {
		const worker = new LatestWorker<ReviewRequest, ReviewResult>(
			'检查',
			() =>
				new Worker(new URL('./review.worker.ts', import.meta.url), {
					type: 'module',
					name: '检查',
				}),
			{
				result: ({ stats, sections, issues }) => {
					this.stats = stats;
					this.sections = sections;
					this.issues = issues;
					this.error = '';
				},
				error: (message) => (this.error = message),
			},
		);
		$effect(() => {
			const { body, post, context } = request();
			const next: ReviewRequest = {
				body,
				...(post && { post }),
				...(context && {
					context: { mediaPaths: context.mediaPaths, postSlugs: context.postSlugs },
				}),
			};
			const timer = setTimeout(() => worker.send(next), pause);
			return () => clearTimeout(timer);
		});
		onDestroy(() => worker.dispose());
	}
}
