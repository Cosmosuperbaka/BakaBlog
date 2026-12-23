// @vitest-environment happy-dom

import { flushSync, mount, unmount } from 'svelte';
import { afterEach, expect, it, vi } from 'vitest';
import LinkBox from '../editor/parts/LinkBox.svelte';
import type { LinkRequest } from '../editor/types.ts';

// 测试进程默认解析到服务端入口，挂载组件需要客户端的生命周期。
vi.mock('svelte', async () => {
	const base = import.meta.resolve('svelte/package.json');
	const { exports } = await import('svelte/package.json');
	await import(new URL(exports['./internal/init-operations'].browser, base).href);
	return import(new URL(exports['.'].browser, base).href);
});

let app: ReturnType<typeof mount>;
afterEach(() => unmount(app));

const apply = vi.fn<LinkRequest['apply']>();
const closed = vi.fn<(back: boolean) => void>();
function open(href: string, needsText = false) {
	apply.mockClear();
	closed.mockClear();
	app = mount(LinkBox, {
		target: document.body,
		props: {
			request: { href, needsText, at: () => ({ left: 0, top: 0, bottom: 20 }), apply, done() {} },
			readerOrigin: 'https://blog.example.com',
			onclose: closed,
		},
	});
	flushSync();
	const form = document.querySelector('form') as HTMLFormElement;
	const inputs = [...form.querySelectorAll('input')];
	return {
		form,
		inputs,
		/** 填好地址，按确定。 */
		submit(value: string) {
			const input = inputs.at(-1) as HTMLInputElement;
			input.value = value;
			input.dispatchEvent(new Event('input', { bubbles: true }));
			form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
			flushSync();
			return input;
		},
	};
}

it('地址用不了就在框里说明，不写进正文；改对了才加上', () => {
	const box = open('');
	expect(document.activeElement).toBe(box.inputs[0]);
	for (const bad of ['', 'javascript:alert(1)', '例子 有空格']) {
		const input = box.submit(bad);
		expect(input.getAttribute('aria-invalid')).toBe('true');
		const note = input.getAttribute('aria-describedby');
		expect(note && document.getElementById(note)?.textContent).toMatch(/。/);
	}
	expect(apply).not.toHaveBeenCalled();
	expect(closed).not.toHaveBeenCalled();
	const input = box.submit('example.com/a');
	expect(input.hasAttribute('aria-invalid')).toBe(false);
	expect(apply).toHaveBeenCalledWith('https://example.com/a', '');
	expect(closed).toHaveBeenCalledWith(true);
});

it('原来有链接时，清空地址就是去掉它；站内链接到前台打开', () => {
	const box = open('/posts/a/');
	const link = box.form.querySelector('a');
	expect(link?.getAttribute('href')).toBe('https://blog.example.com/posts/a/');
	expect(link?.target).toBe('_blank');
	box.submit('');
	expect(apply).toHaveBeenCalledWith('', '');
	expect(box.form.querySelector('a')).toBeNull();
});

it('Esc 收起时把焦点还给正文，点到别处收起的不抢', () => {
	const box = open('', true);
	expect(box.inputs).toHaveLength(2);
	const outside = document.body.appendChild(document.createElement('button'));
	box.form.dispatchEvent(new FocusEvent('focusout', { relatedTarget: outside, bubbles: true }));
	expect(closed).toHaveBeenLastCalledWith(false);
	box.form.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
	expect(closed).toHaveBeenLastCalledWith(true);
	outside.remove();
});
