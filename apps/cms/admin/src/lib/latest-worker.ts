/**
 * 与后台线程打交道：第一次用到时才创建线程；同一时间只算一份，期间来的新请求只留最新的，
 * 旧的不再发出去，所以结果总是按先后到达。线程加载失败或卡住时报错，下一次请求重新创建。
 */
export interface WorkerCallbacks<Result> {
	result(result: Result): void;
	error(message: string): void;
	busy?(busy: boolean): void;
}

export interface WorkerRequest<Request> {
	id: number;
	request: Request;
}
export type WorkerReply<Result> = { id: number; result: Result } | { id: number; error: string };

/** 超过这么久没有回音就当线程卡住了。 */
const stallMs = 20_000;

export class LatestWorker<Request, Result> {
	#worker: Worker | null = null;
	#seq = 0;
	#inflight: number | null = null;
	#queued: Request | null = null;
	#stall: ReturnType<typeof setTimeout> | undefined;
	readonly #name: string;
	readonly #create: () => Worker;
	readonly #callbacks: WorkerCallbacks<Result>;

	/** name 用在报错里，例如「预览」。 */
	constructor(name: string, create: () => Worker, callbacks: WorkerCallbacks<Result>) {
		this.#name = name;
		this.#create = create;
		this.#callbacks = callbacks;
	}

	send(request: Request) {
		if (this.#inflight !== null) {
			this.#queued = request;
			return;
		}
		this.#post(request);
	}

	#ensure(): Worker {
		if (this.#worker) return this.#worker;
		const worker = this.#create();
		worker.onmessage = (event: MessageEvent<WorkerReply<Result>>) => this.#receive(event.data);
		worker.onerror = (event) => {
			event.preventDefault();
			// 脚本取不到时没有原因可说，多半是后台更新过、旧的文件已经换掉。
			const reason = event.message ? `：${event.message}` : '，存好以后刷新页面试试';
			this.#fail(`${this.#name}没能启动${reason}`);
		};
		worker.onmessageerror = () => this.#fail(`${this.#name}收到了无法读取的结果`);
		this.#worker = worker;
		return worker;
	}

	#post(request: Request) {
		const id = ++this.#seq;
		this.#inflight = id;
		this.#callbacks.busy?.(true);
		clearTimeout(this.#stall);
		this.#stall = setTimeout(() => this.#fail(`${this.#name}太久没有完成，已经停下`), stallMs);
		try {
			this.#ensure().postMessage({ id, request } satisfies WorkerRequest<Request>);
		} catch (error) {
			this.#fail(
				`${this.#name}没能启动：${error instanceof Error ? error.message : String(error)}`,
			);
		}
	}

	#receive(reply: WorkerReply<Result>) {
		if (reply.id !== this.#inflight) return;
		clearTimeout(this.#stall);
		this.#inflight = null;
		if ('error' in reply) this.#callbacks.error(`${this.#name}出错了：${reply.error}`);
		else this.#callbacks.result(reply.result);
		const queued = this.#queued;
		this.#queued = null;
		if (queued !== null) this.#post(queued);
		else this.#callbacks.busy?.(false);
	}

	#fail(message: string) {
		// 排着队的那份不再自动重试，免得一个坏掉的线程反复报错；下一次输入会重新创建。
		this.dispose();
		this.#callbacks.error(message);
		this.#callbacks.busy?.(false);
	}

	dispose() {
		clearTimeout(this.#stall);
		this.#worker?.terminate();
		this.#worker = null;
		this.#queued = null;
		this.#inflight = null;
	}
}
