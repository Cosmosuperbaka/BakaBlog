// @vitest-environment happy-dom

import { flushSync, mount, unmount } from 'svelte';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { toast, toaster } from '../components/ui/overlays.svelte.ts';
import Toaster from '../components/ui/Toaster.svelte';
import { motionStage, resetStage } from './motion-stage.ts';

let app: ReturnType<typeof mount>;
const shown = vi.fn();
const box = () => document.querySelector('.toaster') as HTMLElement;

beforeEach(() => {
	motionStage();
	vi.useFakeTimers();
	// happy-dom 没有顶层；只看有没有重新挂到最上面。
	shown.mockClear();
	HTMLElement.prototype.showPopover = shown;
	app = mount(Toaster, { target: document.body });
	flushSync();
});
afterEach(async () => {
	toaster.items.splice(0);
	await unmount(app);
	resetStage();
});
function dialog() {
	const node = document.body.appendChild(document.createElement('dialog'));
	node.showModal();
	return node;
}

it('框开着时提示跟进最上面的那个，框关上再回到页面里', () => {
	toast('已保存');
	flushSync();
	expect(box().parentElement).toBe(document.body);
	const lower = dialog();
	const upper = dialog();
	toast('路径已复制');
	flushSync();
	expect(box().parentElement).toBe(upper);
	expect(shown).toHaveBeenCalledTimes(2);
	upper.close();
	expect(box().parentElement).toBe(lower);
	lower.close();
	expect(box().parentElement).toBe(document.body);
	expect(box().textContent).toContain('路径已复制');
});

it('框连同里面的提示栏一起被撤掉之后，下一条照样看得到', () => {
	const gone = dialog();
	toast('路径已复制');
	flushSync();
	gone.remove();
	toast('已删除', 'danger');
	flushSync();
	expect(document.body.textContent).toContain('已删除');
});
