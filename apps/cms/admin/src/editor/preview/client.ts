/**
 * 与渲染线程打交道：第一次要预览时才创建线程；同一时间只有一份在渲染，
 * 渲染期间来的新请求只留最新的一份，旧的不再发出去，所以结果总是按先后到达。
 * 线程加载失败或卡住时报错，下一次请求重新创建。
 */
import type { Heading } from '@bakablog/markdown/render';
import type { RenderRequest, RenderResponse } from './protocol.ts';

export interface RenderOutput {
	html: string;
	headings: Heading[];
}

export interface RenderCallbacks {
	result(output: RenderOutput): void;
	error(message: string): void;
	busy(busy: boolean): void;
}

/** 超过这么久没有回音就当线程卡住了。 */
const STALL_MS = 20_000;

export type WorkerFactory = () => Worker;

const defaultFactory: WorkerFactory = () =>
	new Worker(new URL('./render.worker.ts', import.meta.url), { type: 'module', name: '预览渲染' });

export class RenderClient {
	#worker: Worker | null = null;
	#seq = 0;
	#inflight: number | null = null;
	#queued: RenderRequest | null = null;
	#stall: ReturnType<typeof setTimeout> | undefined;

	private readonly callbacks: RenderCallbacks;
	private readonly factory: WorkerFactory;

	constructor(callbacks: RenderCallbacks, factory: WorkerFactory = defaultFactory) {
		this.callbacks = callbacks;
		this.factory = factory;
	}

	render(markdown: string, context: RenderRequest['context']) {
		const request: RenderRequest = { id: ++this.#seq, markdown, context };
		if (this.#inflight !== null) {
			this.#queued = request;
			return;
		}
		this.#send(request);
	}

	#ensure(): Worker {
		if (this.#worker) return this.#worker;
		const worker = this.factory();
		worker.onmessage = (event: MessageEvent<RenderResponse>) => this.#receive(event.data);
		worker.onerror = (event) => {
			event.preventDefault();
			this.#fail(`预览没能启动${event.message ? `：${event.message}` : ''}`);
		};
		worker.onmessageerror = () => this.#fail('预览收到了无法读取的结果');
		this.#worker = worker;
		return worker;
	}

	#send(request: RenderRequest) {
		this.#inflight = request.id;
		this.callbacks.busy(true);
		clearTimeout(this.#stall);
		this.#stall = setTimeout(() => this.#fail('预览渲染太久没有完成，已经停下'), STALL_MS);
		try {
			this.#ensure().postMessage(request);
		} catch (error) {
			this.#fail(`预览没能启动：${error instanceof Error ? error.message : String(error)}`);
		}
	}

	#receive(reply: RenderResponse) {
		if (reply.id !== this.#inflight) return;
		clearTimeout(this.#stall);
		this.#inflight = null;
		if (reply.ok) this.callbacks.result({ html: reply.html, headings: reply.headings });
		else this.callbacks.error(`这一版正文没能渲染：${reply.message}`);
		this.#next();
	}

	#fail(message: string) {
		clearTimeout(this.#stall);
		this.#worker?.terminate();
		this.#worker = null;
		this.#inflight = null;
		this.callbacks.error(message);
		// 排着队的那份不再自动重试，免得一个坏掉的线程反复报错；下一次输入会重新创建。
		this.#queued = null;
		this.callbacks.busy(false);
	}

	#next() {
		const queued = this.#queued;
		this.#queued = null;
		if (queued) this.#send(queued);
		else this.callbacks.busy(false);
	}

	dispose() {
		clearTimeout(this.#stall);
		this.#worker?.terminate();
		this.#worker = null;
		this.#queued = null;
		this.#inflight = null;
	}
}
