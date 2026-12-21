import { vi } from 'vitest';

/**
 * happy-dom 没有排版，动画也不会真的走完；这里给出可控的帧、位置与动画。
 * 列表里的条目按先后每条 40px 往下排，位置随 DOM 次序变。
 */
export function motionStage() {
	const frames: FrameRequestCallback[] = [];
	vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => frames.push(callback));
	vi.spyOn(HTMLElement.prototype, 'offsetTop', 'get').mockImplementation(function (
		this: HTMLElement,
	) {
		return [...(this.parentElement?.children ?? [])].indexOf(this) * 40;
	});
	const running: Animation[] = [];
	const animate = vi
		.spyOn(Element.prototype, 'animate')
		.mockImplementation((_keyframes, options) => {
			const animation = {
				cancel() {},
				currentTime: 0,
				playState: 'running',
				onfinish: null,
			} as unknown as Animation;
			// Svelte 的过渡先放一个时长为 0 的占位动画，它结束了才开始真正的那一个。
			if (typeof options === 'object' && options.duration) running.push(animation);
			else queueMicrotask(() => animation.onfinish?.({} as AnimationPlaybackEvent));
			return animation;
		});
	return {
		animate,
		/** 真正占了时间的动画：在哪个节点上、多久。 */
		moves: () =>
			animate.mock.calls.flatMap(([, options], index) =>
				typeof options === 'object' && options.duration
					? [{ node: animate.mock.contexts[index], duration: options.duration }]
					: [],
			),
		/** 走过一帧：到此为止还在屏幕上的条目算停留过。 */
		frame() {
			for (const callback of frames.splice(0)) callback(0);
		},
		/** 让已经开始的动画都走完。 */
		finish() {
			for (const animation of running.splice(0)) animation.onfinish?.({} as AnimationPlaybackEvent);
		},
	};
}

export function setTokens(tokens: Record<string, string>) {
	for (const [name, value] of Object.entries(tokens))
		document.documentElement.style.setProperty(name, value);
}

/** 放在 afterEach 里：令牌、桩与页面都回到原样。 */
export function resetStage() {
	vi.useRealTimers();
	vi.restoreAllMocks();
	vi.unstubAllGlobals();
	document.documentElement.removeAttribute('style');
	document.body.replaceChildren();
}
