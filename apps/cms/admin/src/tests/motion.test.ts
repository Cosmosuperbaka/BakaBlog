// @vitest-environment happy-dom

import { flushSync, mount, tick, unmount } from 'svelte';
import { afterEach, describe, expect, it } from 'vitest';
import { flow, glide, ms } from '../components/ui/motion.ts';
import MotionFixture from './fixtures/MotionFixture.svelte';
import { motionStage, resetStage, setTokens } from './motion-stage.ts';
import { liveProps } from './props.svelte.ts';

const still = { '--t-2': '0ms', '--t-3': '0ms' };
const moving = { '--t-2': '260ms', '--t-3': '420ms', '--ease-slide': 'ease-in-out' };

const cleanups: (() => void)[] = [];
afterEach(() => {
	for (const cleanup of cleanups.splice(0)) cleanup();
	resetStage();
});

function show(items: string[], notice: string | null = null) {
	const props = liveProps({ items, notice });
	const app = mount(MotionFixture, { target: document.body, props });
	cleanups.push(() => void unmount(app));
	flushSync();
	return props;
}
const rows = () => [...document.querySelectorAll('li')];
/** 过渡要隔几个微任务才真正开始：先等同一批都标记好，再走完占位动画。 */
async function started() {
	for (let round = 0; round < 5; round++) await tick();
}
const texts = () => rows().map((row) => row.textContent);

describe('时长令牌', () => {
	it('毫秒与压缩后的秒两种写法都认', () => {
		setTokens({ '--t-1': '420ms', '--t-2': '.42s' });
		expect(ms('--t-1')).toBe(420);
		expect(ms('--t-2')).toBeCloseTo(420);
	});

	it('令牌缺失或归零时得 0', () => {
		setTokens({ '--t-1': '0ms', '--t-2': '0s' });
		expect([ms('--t-1'), ms('--t-2'), ms('--t-3')]).toEqual([0, 0, 0]);
	});
});

describe('收起与离开', () => {
	it('时长为 0 时不产生动画，提示与条目当场移除', () => {
		const { animate, frame } = motionStage();
		setTokens(still);
		const props = show(['甲', '乙']);
		frame();
		props.notice = '提示';
		flushSync();
		expect(document.querySelector('p')).not.toBeNull();
		props.notice = null;
		props.items = ['甲'];
		// 不等微任务：晚一拍才移除，新旧内容就会叠着闪一下。
		flushSync();
		expect(document.querySelector('p')).toBeNull();
		expect(texts()).toEqual(['甲']);
		expect(animate).not.toHaveBeenCalled();
	});

	it('有时长时提示先收起，走完才移除', async () => {
		const { moves, finish } = motionStage();
		setTokens(moving);
		const props = show([], '提示');
		props.notice = null;
		flushSync();
		await started();
		const notice = document.querySelector('p');
		expect(notice).not.toBeNull();
		expect(moves()).toEqual([{ node: notice, duration: 420 }]);
		finish();
		expect(document.querySelector('p')).toBeNull();
	});

	it('列表里少一条时那一条淡出，走完才移除', async () => {
		const { moves, frame, finish } = motionStage();
		setTokens(moving);
		const props = show(['甲', '乙', '丙']);
		frame();
		const leaving = rows()[1];
		props.items = ['甲', '丙'];
		flushSync();
		await started();
		expect(leaving?.isConnected).toBe(true);
		expect(moves()).toEqual([{ node: leaving, duration: 260 }]);
		finish();
		expect(texts()).toEqual(['甲', '丙']);
	});

	it('还没在屏幕上停留过一帧就换掉的直接移除，停留过之后才有退场', async () => {
		const { moves, frame } = motionStage();
		setTokens(moving);
		const props = show(['甲', '乙', '丙']);
		props.items = ['甲', '乙'];
		flushSync();
		await started();
		expect(texts()).toEqual(['甲', '乙']);
		expect(moves()).toEqual([]);
		frame();
		const leaving = rows()[1];
		props.items = ['甲'];
		flushSync();
		await started();
		expect(moves()).toEqual([{ node: leaving, duration: 260 }]);
	});

	it('整批换掉时旧的一批立刻让位，不和新的叠在一起', async () => {
		const { moves, frame } = motionStage();
		setTokens(moving);
		const props = show(['甲', '乙', '丙']);
		frame();
		props.items = ['丁', '戊'];
		flushSync();
		await started();
		expect(texts()).toEqual(['丁', '戊']);
		expect(moves()).toEqual([]);
	});
});

describe('列表的入场与换位', () => {
	const entering = () => rows().map((row) => row.style.animation.includes('ui-rise'));
	function settleEntrance() {
		for (const row of rows())
			row.dispatchEvent(Object.assign(new Event('animationend'), { animationName: 'ui-rise' }));
	}

	it('新加的一条升起，已有的不再出场', async () => {
		motionStage();
		setTokens(moving);
		const props = show(['甲', '乙']);
		expect(entering()).toEqual([true, true]);
		settleEntrance();
		expect(entering()).toEqual([false, false]);
		props.items = ['甲', '新', '乙'];
		flushSync();
		await tick();
		expect(texts()).toEqual(['甲', '新', '乙']);
		expect(entering()).toEqual([false, true, false]);
	});

	it('要旧条目让位时，新的一条等它们滑开再升起；加在末尾就不用等', async () => {
		motionStage();
		setTokens(moving);
		const props = show(['甲', '乙']);
		settleEntrance();
		const waits = (index: number) => rows()[index]?.style.animation.includes('--t-2');
		props.items = ['甲', '乙', '尾'];
		flushSync();
		await tick();
		expect(waits(2)).toBe(false);
		settleEntrance();
		props.items = ['甲', '插队', '乙', '尾'];
		flushSync();
		await tick();
		expect(waits(1)).toBe(true);
	});

	it('换了位置的条目从原处滑过去，没动的不动', async () => {
		const { animate } = motionStage();
		setTokens(moving);
		const props = show(['甲', '乙', '丙']);
		const [first, second] = rows();
		props.items = ['乙', '甲', '丙'];
		flushSync();
		await tick();
		const slides = new Map(
			animate.mock.contexts.map((node, index) => [node, animate.mock.calls[index]]),
		);
		expect(slides.size).toBe(2);
		const options = { duration: 420, easing: 'ease-in-out', composite: 'add' };
		const rest = { translate: '0px 0px' };
		expect(slides.get(first)).toEqual([[{ translate: '0px -40px' }, rest], options]);
		expect(slides.get(second)).toEqual([[{ translate: '0px 40px' }, rest], options]);
	});

	it('卸载后列表再变也不响应', async () => {
		const { animate } = motionStage();
		setTokens(moving);
		const box = document.createElement('ul');
		box.innerHTML = '<li>甲</li><li>乙</li>';
		document.body.append(box);
		const stop = flow(box);
		settleEntrance();
		stop?.();
		box.prepend(document.createElement('li'));
		await tick();
		expect(entering()).toEqual([false, false, false]);
		expect(animate).not.toHaveBeenCalled();
	});
});

describe('当前项的指示', () => {
	/** 一组横排的标签，第 n 项在 100n 处、宽 50(n+1)，整组从 1000 处开始。 */
	function tabs() {
		const box = document.createElement('nav');
		box.getBoundingClientRect = () => new DOMRect(1000, 0, 300, 30);
		const items = [0, 1, 2].map((n) => {
			const item = document.createElement('a');
			item.getBoundingClientRect = () => new DOMRect(1000 + 100 * n, 0, 50 * (n + 1), 30);
			Object.defineProperty(item, 'offsetWidth', { value: 50 * (n + 1) });
			box.append(item);
			return item;
		});
		document.body.append(box);
		return {
			box,
			items,
			async select(index: number) {
				for (const [n, item] of items.entries()) item.classList.toggle('on', n === index);
				await tick();
			},
		};
	}
	function attach(box: HTMLElement, group: string, pseudo: '::before' | '::after' = '::before') {
		const stop = glide(group, pseudo)(box);
		return () => stop?.();
	}

	it('首次就位不动；换到另一项时在新的一项上从旧位置滑来，画在指定的伪元素里', async () => {
		const { animate } = motionStage();
		setTokens(moving);
		const { box, items, select } = tabs();
		await select(0);
		cleanups.push(attach(box, '换项', '::after'));
		expect(animate).not.toHaveBeenCalled();
		await select(1);
		expect(animate.mock.contexts).toEqual([items[1]]);
		const [frames, options] = animate.mock.calls[0] ?? [];
		expect(frames).toMatchObject([
			{ translate: '-100px 0px', scale: '0.5 1' },
			{ translate: '0px 0px', scale: '1 1' },
		]);
		expect(options).toEqual({ duration: 420, easing: 'ease-in-out', pseudoElement: '::after' });
	});

	it('当前项没换，只是别的类名变了，不动', async () => {
		const { animate } = motionStage();
		setTokens(moving);
		const { box, items, select } = tabs();
		await select(0);
		cleanups.push(attach(box, '同一项'));
		items[0]?.classList.add('busy');
		await tick();
		expect(animate).not.toHaveBeenCalled();
	});

	it('换页重新挂载接着从原处滑，真的离开过再回来就从头开始', async () => {
		const { animate, frame } = motionStage();
		setTokens(moving);
		const before = tabs();
		await before.select(0);
		const leaveBefore = attach(before.box, '换页');
		before.box.remove();
		leaveBefore();
		const after = tabs();
		await after.select(2);
		const leaveAfter = attach(after.box, '换页');
		expect(animate.mock.contexts).toEqual([after.items[2]]);
		expect(animate.mock.calls[0]?.[0]).toMatchObject([{ translate: '-200px 0px' }, {}]);
		// 前一页收尾排在这一帧里，不能把新一页刚记下的位置清掉。
		frame();
		await after.select(1);
		expect(animate).toHaveBeenCalledTimes(2);

		leaveAfter();
		frame();
		const again = tabs();
		await again.select(0);
		cleanups.push(attach(again.box, '换页'));
		expect(animate).toHaveBeenCalledTimes(2);
	});
});
