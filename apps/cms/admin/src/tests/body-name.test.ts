// @vitest-environment happy-dom

import { flushSync, mount, unmount } from 'svelte';
import { expect, it, vi } from 'vitest';
import Body from '../components/Body.svelte';
import { api } from '../lib/app.ts';

vi.mock('../lib/app.ts', async () => ({ api: (await import('../lib/api.ts')).createClient() }));

it('编辑器按需加载完成后，可编辑区带上字段名与标签关联，Feedback 才定位得到正文', async () => {
	api.mediaList = vi.fn().mockResolvedValue({ items: [], total: 0 });
	api.postList = vi.fn().mockResolvedValue({ items: [], total: 0 });
	const app = mount(Body, { target: document.body, props: { value: '正文' } });
	flushSync();
	for (let i = 0; i < 100 && !document.querySelector('.cm-content'); i++)
		await new Promise((resolve) => setTimeout(resolve, 50));
	await new Promise((resolve) => setTimeout(resolve, 100));
	const content = document.querySelector('.cm-content');
	expect(content).not.toBeNull();
	expect(content?.getAttribute('name')).toBe('body');
	expect(document.getElementsByName('body')[0]).toBe(content);
	const label = content?.getAttribute('aria-labelledby');
	expect(label && document.getElementById(label)?.textContent).toBe('正文');
	unmount(app);
});
