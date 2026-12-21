/**
 * 可视编辑里原文块（表格、公式、折叠……）的小预览：各块共用一个渲染线程，逐个排队。
 */
import { RenderClient, type WorkerFactory } from './client.ts';
import type { RenderRequest } from './protocol.ts';

interface Job {
	markdown: string;
	context: RenderRequest['context'];
	done(html: string | null): void;
	cancelled: boolean;
}

export class FragmentRenderer {
	private readonly jobs: Job[] = [];
	private current: Job | null = null;
	private readonly client: RenderClient;

	constructor(factory?: WorkerFactory) {
		this.client = new RenderClient(
			{
				result: ({ html }) => this.settle(html),
				error: () => this.settle(null),
				busy: () => {},
			},
			factory,
		);
	}

	/** 画不出来时给 null，由调用方退回原文。返回取消函数。 */
	render(markdown: string, context: RenderRequest['context'], done: Job['done']) {
		const job: Job = { markdown, context, done, cancelled: false };
		this.jobs.push(job);
		this.next();
		return () => {
			job.cancelled = true;
		};
	}

	private settle(html: string | null) {
		const job = this.current;
		this.current = null;
		if (job && !job.cancelled) job.done(html);
		// 等渲染客户端收拾完这一轮再发下一个。
		queueMicrotask(() => this.next());
	}

	private next() {
		if (this.current) return;
		let job = this.jobs.shift();
		while (job?.cancelled) job = this.jobs.shift();
		if (!job) return;
		this.current = job;
		this.client.render(job.markdown, job.context);
	}

	dispose() {
		for (const job of this.jobs) job.cancelled = true;
		this.jobs.length = 0;
		if (this.current) this.current.cancelled = true;
		this.client.dispose();
	}
}
