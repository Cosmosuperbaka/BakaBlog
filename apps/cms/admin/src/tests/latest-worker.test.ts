import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { LatestWorker } from '../lib/latest-worker.ts';

const workers: FakeWorker[] = [];
class FakeWorker {
	onmessage?: (event: { data: unknown }) => void;
	onerror?: (event: { message?: string; preventDefault(): void }) => void;
	sent: { id: number; request: string }[] = [];
	terminate = vi.fn();
	constructor() {
		workers.push(this);
	}
	postMessage(data: { id: number; request: string }) {
		this.sent.push(data);
	}
	reply(result: unknown) {
		this.onmessage?.({ data: { id: this.sent.at(-1)?.id, result } });
	}
}
const log: string[] = [];
const client = (create: () => FakeWorker = () => new FakeWorker()) =>
	new LatestWorker<string, string>('预览', () => create() as unknown as Worker, {
		result: (text) => log.push(text),
		error: (text) => log.push(text),
		busy: (busy) => log.push(busy ? '忙' : '闲'),
	});

beforeEach(() => vi.useFakeTimers());
afterEach(() => {
	vi.useRealTimers();
	workers.length = 0;
	log.length = 0;
});

it('同一时间只算一份，期间来的只留最新的', () => {
	const worker = client();
	for (const text of ['一', '二', '三']) worker.send(text);
	expect(workers[0]?.sent.map(({ request }) => request)).toEqual(['一']);
	workers[0]?.reply('甲');
	expect(workers[0]?.sent.map(({ request }) => request)).toEqual(['一', '三']);
	workers[0]?.reply('丙');
	expect(log).toEqual(['忙', '甲', '忙', '丙', '闲']);
	expect(workers).toHaveLength(1);
});

it('线程出错或卡住时报错并丢掉排队的，下一次重新创建', () => {
	const worker = client();
	worker.send('一');
	worker.send('二');
	workers[0]?.onerror?.({ message: '载入失败', preventDefault() {} });
	expect(log).toEqual(['忙', '预览没能启动：载入失败', '闲']);
	expect(workers[0]?.terminate).toHaveBeenCalled();
	worker.send('三');
	expect(workers[1]?.sent.map(({ request }) => request)).toEqual(['三']);
	vi.advanceTimersByTime(20_000);
	expect(log.slice(-2)).toEqual(['预览太久没有完成，已经停下', '闲']);
	workers[1]?.reply('迟到的');
	expect(log).not.toContain('迟到的');
});

it('线程算不出来时带回原因；浏览器不让创建时也只是报错', () => {
	const worker = client();
	worker.send('一');
	workers[0]?.onmessage?.({ data: { id: 1, error: '读不懂' } });
	expect(log).toEqual(['忙', '预览出错了：读不懂', '闲']);
	const blocked = client(() => {
		throw new Error('不允许');
	});
	expect(() => blocked.send('一')).not.toThrow();
	expect(log).toContain('预览没能启动：不允许');
	const missing = client();
	missing.send('一');
	workers.at(-1)?.onerror?.({ preventDefault() {} });
	expect(log).toContain('预览没能启动，存好以后刷新页面试试');
});
