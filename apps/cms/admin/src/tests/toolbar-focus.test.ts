// @vitest-environment happy-dom

import { flushSync, mount, unmount } from 'svelte';
import { expect, it, vi } from 'vitest';
import Toolbar from '../editor/parts/Toolbar.svelte';
import type { Command } from '../editor/types.ts';

it('工具条只占一个 Tab 停靠点，方向键在按钮间移动并首尾相接', () => {
	const onrun = vi.fn();
	const onimage = vi.fn();
	const app = mount(Toolbar, {
		target: document.body,
		props: { active: { block: 'h2', on: new Set<Command>(['bold']) }, onrun, onimage },
	});
	flushSync();
	const tools = () => [...document.querySelectorAll<HTMLElement>('[data-tool]')];
	const stops = () => tools().filter((tool) => tool.tabIndex === 0);
	const press = (key: string) => {
		document.activeElement?.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));
		flushSync();
	};
	expect(stops()).toEqual([tools()[0]]);
	tools()[0]?.focus();
	press('ArrowLeft');
	expect(document.activeElement).toBe(tools().at(-1));
	expect(stops()).toEqual([tools().at(-1)]);
	press('ArrowRight');
	expect(document.activeElement).toBe(tools()[0]);
	const tool = (name: string) => document.querySelector<HTMLElement>(`[data-tool="${name}"]`);
	expect((tool('style') as HTMLSelectElement).value).toBe('h2');
	expect(tool('bold')?.getAttribute('aria-pressed')).toBe('true');
	expect(tool('table')?.hasAttribute('aria-pressed')).toBe(false);
	tool('quote')?.click();
	tool('image')?.click();
	expect(onrun).toHaveBeenCalledExactlyOnceWith('quote');
	expect(onimage).toHaveBeenCalledOnce();
	unmount(app);
});
