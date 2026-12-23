// @vitest-environment happy-dom

import { flushSync, mount, unmount } from 'svelte';
import { expect, it, vi } from 'vitest';
import Body from '../components/Body.svelte';
import MediaRef from '../components/MediaRef.svelte';
import { api } from '../lib/app.ts';
import { siteIndex } from '../lib/site-index.svelte.ts';
import { original } from './post.ts';

// 测试进程默认解析到服务端入口，挂载组件需要客户端的生命周期。
vi.mock('svelte', async () => {
	const base = import.meta.resolve('svelte/package.json');
	const { exports } = await import('svelte/package.json');
	await import(new URL(exports['./internal/init-operations'].browser, base).href);
	return import(new URL(exports['.'].browser, base).href);
});
vi.mock('../lib/app.ts', async () => ({
	api: (await import('../lib/api.ts')).createClient(),
	admin: { readerOrigin: null },
}));

it('首次进入文章编辑页，正文和封面依次挂载后站内索引就绪', async () => {
	api.mediaList = vi.fn().mockResolvedValue({ items: [], total: 0 });
	api.postList = vi.fn().mockResolvedValue({ items: [{ ...original, tags: ['随笔'] }], total: 1 });
	const target = document.body;
	const body = mount(Body, { target, props: { value: '' } });
	const cover = mount(MediaRef, { target, props: { value: null } });
	try {
		flushSync();
		expect(api.postList).toHaveBeenCalledTimes(1);
		await siteIndex.load();
		expect(siteIndex.ready).toBe(true);
		expect(siteIndex.posts.get(original.slug)?.title).toBe(original.title);
		expect(siteIndex.tags).toEqual(['随笔']);
		expect(api.mediaList).toHaveBeenCalledTimes(1);
	} finally {
		await unmount(cover);
		await unmount(body);
	}
});
