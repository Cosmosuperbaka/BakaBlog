// @vitest-environment happy-dom

import { flushSync, mount, tick, unmount } from 'svelte';
import { expect, it } from 'vitest';
import ToolbarFixture from './fixtures/ToolbarFixture.svelte';

it('按钮变少后，工具条里仍有一个 tabindex=0 的落脚点，Tab 不会整条跳过', async () => {
	const app = mount(ToolbarFixture, { target: document.body });
	flushSync();
	const buttons = () => [...document.querySelectorAll<HTMLButtonElement>('button[data-tool]')];
	expect(buttons()).toHaveLength(12);
	buttons().at(-1)?.focus();
	flushSync();
	expect(buttons().filter((button) => button.tabIndex === 0)).toEqual([buttons().at(-1)]);
	(app as unknown as { shrink(): void }).shrink();
	flushSync();
	await tick();
	expect(buttons()).toHaveLength(5);
	expect(buttons().filter((button) => button.tabIndex === 0)).toEqual([buttons().at(-1)]);
	unmount(app);
});
