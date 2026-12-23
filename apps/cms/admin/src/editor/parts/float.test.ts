// @vitest-environment happy-dom

import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { Coords } from '../types.ts';
import { float } from './float.ts';

let node: HTMLElement;
let stop: (() => void) | undefined;
let spot: Coords | null;
let height: number;
let resized: () => void;

beforeEach(() => {
	vi.stubGlobal(
		'ResizeObserver',
		class {
			constructor(run: () => void) {
				resized = run;
			}
			observe() {}
			disconnect() {}
		},
	);
	window.innerWidth = 1000;
	window.innerHeight = 600;
	node = document.body.appendChild(document.createElement('div'));
	Object.defineProperties(node, {
		offsetWidth: { value: 200 },
		offsetHeight: {
			get: () => Math.min(height, Number.parseFloat(node.style.getPropertyValue('--room'))),
		},
	});
});
afterEach(() => {
	stop?.();
	node.remove();
	vi.unstubAllGlobals();
});

function open(at: Coords, tall: number) {
	spot = at;
	height = tall;
	stop = float(() => spot, 10)(node) as () => void;
}
const place = () => ({
	left: Number.parseFloat(node.style.left),
	top: Number.parseFloat(node.style.top),
});
const line = (top: number, left = 100): Coords => ({ left, top, bottom: top + 20 });

it('默认在下面，跟着滚动走，左右不出窗口', () => {
	open(line(100), 200);
	expect(place()).toEqual({ left: 100, top: 130 });
	spot = line(60, 950);
	document.body.dispatchEvent(new Event('scroll'));
	expect(place()).toEqual({ left: 792, top: 90 });
	stop?.();
	spot = line(200);
	window.dispatchEvent(new Event('resize'));
	expect(place().top).toBe(90);
});

it('下面放不下就翻上去，变矮以后留在上面，不来回跳', () => {
	open(line(450), 300);
	expect(place().top).toBe(140);
	height = 60;
	resized();
	expect(place().top).toBe(380);
	spot = line(40);
	resized();
	expect(place().top).toBe(70);
});

it('那一处不在页面上了就停在原地', () => {
	open(line(100), 200);
	spot = null;
	window.dispatchEvent(new Event('resize'));
	expect(place().top).toBe(130);
});

it('窗口太矮时只用宽裕的那一边，不盖住正在写的一行', () => {
	window.innerHeight = 260;
	open(line(120), 340);
	expect(node.style.getPropertyValue('--room')).toBe('102px');
	expect(place().top).toBe(150);
});
