// @vitest-environment happy-dom

import { flushSync, mount, unmount } from 'svelte';
import { afterEach, expect, it, vi } from 'vitest';
import Preview from '../editor/parts/Preview.svelte';
import type { RenderCallbacks } from '../editor/preview/client.ts';

// 测试进程默认解析到服务端入口，挂载组件需要客户端的生命周期。
vi.mock('svelte', async () => {
	const base = import.meta.resolve('svelte/package.json');
	const { exports } = await import('svelte/package.json');
	await import(new URL(exports['./internal/init-operations'].browser, base).href);
	return import(new URL(exports['.'].browser, base).href);
});
const html = `<p>看<a href="/posts/a/">站内</a>、<a href="https://example.com/" target="_blank" rel="noopener noreferrer">外站</a>、<a href="mailto:me@example.com">邮箱</a>与注<sup><a href="#user-content-%E4%B8%80" id="ref-1" data-footnote-ref>1</a></sup></p><ol><li id="user-content-一">注文</li></ol>`;
vi.mock('../editor/preview/client.ts', () => ({
	RenderClient: class {
		private readonly callbacks: RenderCallbacks;
		constructor(callbacks: RenderCallbacks) {
			this.callbacks = callbacks;
		}
		render() {
			this.callbacks.result({ html, headings: [] });
		}
		dispose() {}
	},
}));
vi.mock('../editor/preview/shadow.ts', () => ({
	proseRoot(host: HTMLElement) {
		const root = host.shadowRoot ?? host.attachShadow({ mode: 'open' });
		const article =
			root.querySelector('article') ?? root.appendChild(document.createElement('article'));
		return { root, article };
	},
}));

let app: ReturnType<typeof mount>;
afterEach(() => unmount(app));

async function open(readerOrigin: string | null) {
	app = mount(Preview, {
		target: document.body,
		props: { value: '正文', media: undefined, posts: undefined, readerOrigin },
	});
	flushSync();
	const root = document.querySelector('.host')?.shadowRoot as ShadowRoot;
	await vi.waitFor(() => expect(root.querySelector('a')).not.toBeNull());
	const [inside, outside, mail, note] = root.querySelectorAll('a');
	const click = (link: Element | undefined, type = 'click', init: MouseEventInit = {}) => {
		const event = new MouseEvent(type, {
			bubbles: true,
			cancelable: true,
			composed: true,
			...init,
		});
		link?.dispatchEvent(event);
		return event;
	};
	return { root, inside, outside, mail, note, click };
}

it('站内链接换成前台的地址另开标签，外站与邮箱不动', async () => {
	const { inside, outside, mail, click } = await open('https://blog.example.com');
	expect(inside?.getAttribute('href')).toBe('https://blog.example.com/posts/a/');
	expect(inside?.target).toBe('_blank');
	expect(outside?.getAttribute('href')).toBe('https://example.com/');
	expect(click(mail).defaultPrevented).toBe(false);
	expect(click(inside, 'auxclick', { button: 1 }).defaultPrevented).toBe(false);
});

it('不知道前台地址时，站内链接点了也不离开这一页', async () => {
	const { inside, click } = await open(null);
	expect(inside?.hasAttribute('target')).toBe(false);
	expect(click(inside).defaultPrevented).toBe(true);
	expect(click(inside, 'auxclick', { button: 1 }).defaultPrevented).toBe(true);
	expect(click(inside, 'auxclick', { button: 2 }).defaultPrevented).toBe(false);
});

it('脚注在预览里滚过去并接住焦点，不改后台的地址', async () => {
	const { root, note, click } = await open(null);
	const item = root.querySelector('li') as HTMLElement;
	item.scrollIntoView = vi.fn();
	expect(click(note).defaultPrevented).toBe(true);
	expect(item.scrollIntoView).toHaveBeenCalled();
	expect(root.activeElement).toBe(item);
});
