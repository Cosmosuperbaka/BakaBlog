// @vitest-environment happy-dom

import { flushSync, mount, unmount } from 'svelte';
import { expect, it, vi } from 'vitest';
import Menu from '../components/ui/Menu.svelte';

// 测试进程默认解析到服务端入口，挂载组件需要客户端的生命周期。
vi.mock('svelte', async () => {
	const base = import.meta.resolve('svelte/package.json');
	const { exports } = await import('svelte/package.json');
	await import(new URL(exports['./internal/init-operations'].browser, base).href);
	return import(new URL(exports['.'].browser, base).href);
});

it('菜单开着时页面一滚或窗口一变就收起，菜单里面的滚动不算', () => {
	const app = mount(Menu, { target: document.body, props: { items: [{ label: '移进回收站' }] } });
	flushSync();
	const menu = document.querySelector('[role="menu"]') as HTMLElement;
	const hide = vi.fn();
	menu.hidePopover = hide;
	const toggle = (newState: string) => {
		menu.dispatchEvent(Object.assign(new Event('toggle'), { newState }));
		flushSync();
	};
	const happen = (target: EventTarget, type: string) => {
		hide.mockClear();
		target.dispatchEvent(new Event(type));
		return hide.mock.calls.length;
	};
	expect(happen(document, 'scroll')).toBe(0);
	toggle('open');
	expect(document.activeElement?.textContent).toContain('移进回收站');
	expect(happen(menu, 'scroll')).toBe(0);
	expect(happen(document, 'scroll')).toBe(1);
	expect(happen(window, 'resize')).toBe(1);
	toggle('closed');
	expect(happen(document, 'scroll')).toBe(0);
	unmount(app);
});
