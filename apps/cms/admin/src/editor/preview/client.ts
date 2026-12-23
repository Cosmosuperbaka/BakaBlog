import { LatestWorker, type WorkerCallbacks } from '../../lib/latest-worker.ts';
import type { RenderOutput, RenderRequest } from './protocol.ts';

export type RenderCallbacks = WorkerCallbacks<RenderOutput>;

export class RenderClient extends LatestWorker<RenderRequest, RenderOutput> {
	constructor(callbacks: RenderCallbacks) {
		super(
			'预览',
			() =>
				new Worker(new URL('./render.worker.ts', import.meta.url), {
					type: 'module',
					name: '预览渲染',
				}),
			callbacks,
		);
	}
	render(markdown: string, context: RenderRequest['context']) {
		this.send({ markdown, context });
	}
}
