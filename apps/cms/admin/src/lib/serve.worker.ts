/// <reference lib="webworker" />
import type { WorkerReply, WorkerRequest } from './latest-worker.ts';

/** 线程这一头：每收到一份就算一份，算不出来时把原因带回去。 */
export function serve<Request, Result>(handle: (request: Request) => Result | Promise<Result>) {
	self.onmessage = async ({ data }: MessageEvent<WorkerRequest<Request>>) => {
		const { id } = data;
		let reply: WorkerReply<Result>;
		try {
			reply = { id, result: await handle(data.request) };
		} catch (error) {
			reply = { id, error: error instanceof Error ? error.message : String(error) };
		}
		self.postMessage(reply);
	};
}
