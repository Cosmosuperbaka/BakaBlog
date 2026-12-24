import { maxVisitSeconds, visitProgressSchema, visitStartSchema } from '@bakablog/contract';
import { expect, it, vi } from 'vitest';
import { deviceOf, follow, pageOf, referrerOf, shown, welcome } from './visit.ts';

/** 一个假的页面：时间与读到的位置由测试拨动。正文长五屏，屏幕占两成。 */
function open({ body = true, start = async () => true } = {}) {
	let time = 1000;
	let top = 0;
	const started = vi.fn(start);
	const progress = vi.fn();
	const visit = follow({
		now: () => time,
		view: () => (body ? { top, bottom: top + 0.2 } : null),
		most: maxVisitSeconds,
		start: started,
		progress,
	});
	return {
		...visit,
		started,
		wait(seconds: number) {
			time += seconds * 1000;
		},
		/** 滚到正文的这个位置。 */
		scroll(to: number) {
			top = to;
			visit.stir();
		},
		/** 离开，返回到此刻为止报过的进度。 */
		async leave() {
			visit.leave();
			await new Promise(setImmediate);
			return progress.mock.calls.map(([total]) => visitProgressSchema.parse(total));
		},
	};
}

it('打开时报一次；离开时报停留与读到的位置', async () => {
	const page = open();
	page.show();
	expect(page.started).toHaveBeenCalledTimes(1);
	page.wait(30);
	page.scroll(0.3);
	page.wait(12.9);
	expect(await page.leave()).toEqual([{ seconds: 42, depth: 50 }]);
});

it('没显示过的页面不报，预渲染的等真正显示了再报', async () => {
	const page = open();
	page.scroll(0.5);
	page.wait(60);
	expect(await page.leave()).toEqual([]);
	expect(page.started).not.toHaveBeenCalled();
	page.show();
	expect(page.started).toHaveBeenCalledTimes(1);
	page.wait(5);
	// 显示之前过去的时间不算。
	expect(await page.leave()).toMatchObject([{ seconds: 5 }]);
});

it('切走再回来、从往返缓存里回来都是同一次，看不见的时间不算，累计着报', async () => {
	const page = open();
	page.show();
	page.wait(10);
	expect(await page.leave()).toEqual([{ seconds: 10, depth: 20 }]);
	page.wait(100);
	page.scroll(0.8);
	page.show();
	page.wait(3);
	// 换回标签页与从往返缓存里回来，信号可能不止一个。
	page.show();
	page.wait(4);
	expect(await page.leave()).toEqual([
		{ seconds: 10, depth: 20 },
		{ seconds: 17, depth: 100 },
	]);
	expect(page.started).toHaveBeenCalledTimes(1);
});

it('一次离开有两个信号，只报一次；和上次一样的也不再报', async () => {
	const page = open();
	page.show();
	page.wait(10);
	await page.leave();
	expect(await page.leave()).toHaveLength(1);
	page.show();
	page.wait(0.5);
	expect(await page.leave()).toHaveLength(1);
	page.show();
	page.wait(0.5);
	expect(await page.leave()).toHaveLength(2);
});

it('三分钟没有动静就不再计时，动了接着算', async () => {
	const page = open();
	page.show();
	page.wait(60);
	page.stir();
	page.wait(1000);
	page.stir();
	page.wait(20);
	expect(await page.leave()).toMatchObject([{ seconds: 60 + 180 + 20 }]);
});

it('一次最多记三小时，超了服务端会整个不收', async () => {
	const page = open();
	page.show();
	for (let minute = 0; minute < 200; minute++) {
		page.wait(60);
		page.stir();
	}
	expect(await page.leave()).toMatchObject([{ seconds: maxVisitSeconds }]);
});

it('没有正文的页面只报停留；正文比屏幕短时不超过百分之百', async () => {
	const plain = open({ body: false });
	plain.show();
	plain.wait(3);
	plain.stir();
	expect(await plain.leave()).toEqual([{ seconds: 3, depth: 0 }]);
	const short = open();
	short.show();
	short.wait(2);
	short.scroll(0.95);
	expect(await short.leave()).toEqual([{ seconds: 2, depth: 100 }]);
});

it('刚打开的两秒里不看读到哪里：恢复上次的位置、一眼就走都不算', async () => {
	const page = open();
	page.show();
	for (const top of [0.9, 0.7, 0.5]) {
		page.wait(0.6);
		page.scroll(top);
	}
	page.wait(0.1);
	expect(await page.leave()).toEqual([{ seconds: 1, depth: 0 }]);
	// 接着读的，从停下的地方算起；换回标签页不用再等两秒。
	page.show();
	page.wait(0.2);
	expect((await page.leave()).at(-1)).toEqual({ seconds: 2, depth: 70 });
});

it('还没滚到正文就走，读到的位置是 0', async () => {
	const page = open();
	page.scroll(-0.5);
	page.show();
	page.wait(4);
	expect(await page.leave()).toEqual([{ seconds: 4, depth: 0 }]);
});

it('往回滚不减；点脚注跳到文末不算读到底，回到原处接着读才算', async () => {
	const page = open();
	page.show();
	page.wait(2);
	page.scroll(0.3);
	page.jump(true);
	// 平滑滚动一路经过的地方也不算。
	for (const top of [0.35, 0.5, 0.65, 0.8]) {
		page.wait(0.2);
		page.scroll(top);
	}
	page.wait(8);
	page.stir();
	expect(await page.leave()).toMatchObject([{ depth: 50 }]);
	page.show();
	page.wait(1);
	page.scroll(0.3);
	page.scroll(0.1);
	page.scroll(0.6);
	expect((await page.leave()).at(-1)).toMatchObject({ depth: 80 });
});

it('从目录跳到后面接着读照样算，路过的与没停下的不算', async () => {
	const page = open();
	page.show();
	page.wait(5);
	page.scroll(0);
	page.jump(false);
	page.wait(0.5);
	page.scroll(0.8);
	expect(await page.leave()).toMatchObject([{ depth: 20 }]);
	page.show();
	page.jump(false);
	page.wait(2);
	page.scroll(0.5);
	expect((await page.leave()).at(-1)).toMatchObject({ depth: 70 });
	// 正在看脚注时又从目录跳走，就不必再回去了。
	page.show();
	page.jump(true);
	page.wait(2);
	page.scroll(0.8);
	page.jump(false);
	page.wait(2);
	page.scroll(0.6);
	expect((await page.leave()).at(-1)).toMatchObject({ depth: 80 });
});

it('进度等打开那次送到了再送；没送到就不送', async () => {
	let arrive = (_: boolean) => {};
	const slow = open({
		start: () =>
			new Promise((resolve) => {
				arrive = resolve;
			}),
	});
	slow.show();
	slow.wait(3);
	expect(await slow.leave()).toEqual([]);
	arrive(true);
	expect(await slow.leave()).toHaveLength(1);

	const lost = open({ start: async () => false });
	lost.show();
	lost.wait(3);
	expect(await lost.leave()).toEqual([]);
});

it('预渲染的页面刚变成可见时还不算显示了', () => {
	expect(shown({ visibilityState: 'visible' })).toBe(true);
	expect(shown({ visibilityState: 'visible', prerendering: false })).toBe(true);
	expect(shown({ visibilityState: 'visible', prerendering: true })).toBe(false);
	expect(shown({ visibilityState: 'hidden' })).toBe(false);
});

it('读者要求不要跟踪就不报', () => {
	expect(welcome({ doNotTrack: null })).toBe(true);
	expect(welcome({ doNotTrack: '0', globalPrivacyControl: false })).toBe(true);
	expect(welcome({ doNotTrack: '1' })).toBe(false);
	expect(welcome({ doNotTrack: null, globalPrivacyControl: true })).toBe(false);
});

it.each([
	['鼠标', false, 390, 844, 'desktop'],
	['竖着的手机', true, 390, 844, 'phone'],
	['横着的手机', true, 932, 430, 'phone'],
	['小平板', true, 744, 1133, 'tablet'],
] as const)('认设备：%s', (_, touch, width, height, device) => {
	expect(deviceOf(touch, width, height)).toBe(device);
});

it('找不到的地址解码后截短，引荐页去掉查询串与片段，都合契约', () => {
	const send = (pathname: string, referrer: string) =>
		visitStartSchema.parse({
			id: crypto.randomUUID(),
			page: pageOf({ kind: 'missing' }, pathname),
			referrer: referrerOf(referrer),
			device: 'phone',
		});
	expect(send('/posts/%E6%B5%B7/', 'https://example.com/a?q=1#b')).toMatchObject({
		page: { kind: 'missing', path: '/posts/海/' },
		referrer: 'https://example.com/a',
	});
	expect(send('/%E0%A4%A', 'https://example.com/#a?b')).toMatchObject({
		page: { path: '/%E0%A4%A' },
		referrer: 'https://example.com/',
	});
	const long = send(`/${'长'.repeat(400)}`, `https://example.com/${'a'.repeat(600)}`);
	expect(long.referrer).toHaveLength(500);
	expect(long.page).toHaveProperty('path.length', 300);
	expect(pageOf({ kind: 'post', slug: 'sea' }, '/posts/sea/')).toEqual({
		kind: 'post',
		slug: 'sea',
	});
});
