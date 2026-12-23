// @vitest-environment happy-dom

import { afterEach, expect, it, vi } from 'vitest';
import { scrollToPlace } from './scroll.ts';

afterEach(() => {
	vi.unstubAllGlobals();
});

/** 页面现在能滚到多深由 room 决定；grow 让页面长高并通知观察者。 */
function page(room: number) {
	let watching: (() => void) | undefined;
	vi.stubGlobal(
		'ResizeObserver',
		class {
			constructor(notify: () => void) {
				watching = notify;
			}
			observe() {}
			disconnect() {
				watching = undefined;
			}
		},
	);
	vi.stubGlobal('scrollY', 0);
	vi.stubGlobal('scrollTo', ({ top }: { top: number }) => {
		vi.stubGlobal('scrollY', Math.min(top, room));
	});
	return {
		get following() {
			return !!watching;
		},
		grow(next: number) {
			room = next;
			watching?.();
			return window.scrollY;
		},
	};
}

it('内容还没长到那么高时边长边跟，到了位置就停手', () => {
	const view = page(0);
	scrollToPlace(600);
	expect(view.grow(300)).toBe(300);
	expect(view.following).toBe(true);
	expect(view.grow(900)).toBe(600);
	expect(view.following).toBe(false);
});

it('本来就够高的直接滚到，新到的一页回到顶端', () => {
	const view = page(900);
	expect(scrollToPlace(600)).toBeUndefined();
	expect(window.scrollY).toBe(600);
	scrollToPlace(0);
	expect(window.scrollY).toBe(0);
	expect(view.following).toBe(false);
});

it.each(['wheel', 'touchstart', 'pointerdown', 'keydown'])(
	'站主先动了手（%s）就不再拉回去',
	(type) => {
		const view = page(0);
		scrollToPlace(600);
		window.dispatchEvent(new Event(type));
		expect(view.following).toBe(false);
		expect(view.grow(900)).toBe(0);
	},
);

it('还没跟到就又换了一页，前一页的不再跟', () => {
	const view = page(0);
	scrollToPlace(600)?.();
	expect(view.following).toBe(false);
});
