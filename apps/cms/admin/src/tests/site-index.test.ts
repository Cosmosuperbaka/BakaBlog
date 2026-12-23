// @vitest-environment svelte-client

import type { Media } from '@bakablog/contract';
import { expect, it, vi } from 'vitest';
import { ApiError } from '../lib/api.ts';
import { api } from '../lib/app.ts';
import { mediaIndex } from '../lib/media-index.svelte.ts';
import { siteIndex } from '../lib/site-index.svelte.ts';
import { original, time } from './post.ts';

vi.mock('../lib/app.ts', async () => ({ api: (await import('../lib/api.ts')).createClient() }));

const image: Media = {
	id: 'photo',
	filename: 'photo.png',
	mime: 'image/png',
	size: 10,
	width: 32,
	height: 16,
	path: '/media/photo/photo.png',
	sha256: '0'.repeat(64),
	createdAt: time,
};

it('站内索引失败可重试，正文和封面并发加载时共用分页读取的媒体', async () => {
	api.mediaList = vi
		.fn()
		.mockRejectedValueOnce(new Error())
		.mockResolvedValueOnce({
			items: Array.from({ length: 100 }, (_, i) => ({ ...image, id: String(i), path: String(i) })),
			total: 101,
		})
		.mockResolvedValueOnce({ items: [image], total: 101 });
	api.postList = vi
		.fn()
		.mockResolvedValueOnce({ items: [], total: 0 })
		.mockResolvedValueOnce({
			items: Array.from({ length: 100 }, (_, i) => ({
				...original,
				slug: String(i),
				tags: ['日记'],
			})),
			total: 101,
		})
		.mockResolvedValueOnce({ items: [{ ...original, tags: ['随笔'] }], total: 101 });
	await siteIndex.load();
	expect(siteIndex.ready).toBe(false);
	await Promise.all([siteIndex.load(), mediaIndex.load(), siteIndex.load()]);
	for (const read of [api.mediaList, api.postList]) {
		expect(read).toHaveBeenCalledTimes(3);
		expect(read).toHaveBeenNthCalledWith(2, { limit: 100, offset: 0 });
		expect(read).toHaveBeenLastCalledWith({ limit: 100, offset: 100 });
	}
	expect(siteIndex.ready).toBe(true);
	expect(mediaIndex.find(image.id)).toEqual(image);
	expect(siteIndex.media.get(image.path)).toEqual({ width: 32, height: 16 });
	expect(siteIndex.posts.get(original.slug)?.title).toBe(original.title);
	expect(siteIndex.tags).toEqual(['日记', '随笔']);
});

it('每次打开编辑区都重读：刚发布的、改了地址的马上能链接到，草稿与回收站里的不能', async () => {
	api.mediaList = vi.fn().mockResolvedValue({ items: [image], total: 1 });
	const live = { ...original, status: 'published' as const, publishedAt: time };
	api.postList = vi
		.fn()
		.mockResolvedValueOnce({
			items: [
				{ ...live, id: 'a', slug: 'harbor' },
				{ ...original, id: 'b', slug: 'draft' },
			],
			total: 2,
		})
		.mockRejectedValueOnce(new Error())
		.mockResolvedValueOnce({
			items: [
				{ ...live, id: 'c', slug: 'island' },
				{ ...live, id: 'a', slug: 'pier', previousSlugs: ['harbor'] },
			],
			total: 2,
		});
	await siteIndex.load();
	expect([...siteIndex.postSlugs]).toEqual(['harbor']);
	expect([...siteIndex.posts.keys()]).toEqual(['harbor', 'draft']);

	await siteIndex.load();
	expect(siteIndex.ready).toBe(true);
	expect([...siteIndex.postSlugs]).toEqual(['harbor']);

	await siteIndex.load();
	expect([...siteIndex.postSlugs]).toEqual(['island', 'pier', 'harbor']);
	expect([...siteIndex.posts.keys()]).toEqual(['island', 'pier']);
});

it('正文上传按原文件名生成替代文字，预览立即可用，失败和取消原样传给编辑器', async () => {
	const file = new File(['x'], '海边.傍晚.png');
	const media = { ...image, id: 'new', path: '/media/new/photo.png' };
	const failure = new ApiError(413, 'payload_too_large', '图片太大');
	const cancelled = new ApiError(0, 'cancelled', '已取消');
	api.mediaUpload = vi
		.fn()
		.mockRejectedValueOnce(failure)
		.mockRejectedValueOnce(cancelled)
		.mockResolvedValue(media);
	const { upload } = mediaIndex;
	await expect(upload(file)).rejects.toBe(failure);
	await expect(upload(file)).rejects.toBe(cancelled);
	expect(mediaIndex.find(media.id)).toBeUndefined();
	await expect(upload(file)).resolves.toEqual({ path: media.path, alt: '海边.傍晚' });
	expect(api.mediaUpload).toHaveBeenLastCalledWith(file);
	expect(mediaIndex.find(media.id)).toEqual(media);
	expect(siteIndex.mediaPaths.has(media.path)).toBe(true);
});

it('刷新保留途中补入的图片，同一张图以服务端为准，后续刷新仍能移除旧图', async () => {
	const fresh = { ...image, id: 'fresh', path: '/media/fresh/photo.png' };
	const picked = { ...image, id: 'picked', path: '/media/picked/photo.png' };
	const updated = { ...picked, width: 64 };
	const page = Promise.withResolvers<{ items: Media[]; total: number }>();
	api.mediaList = vi
		.fn()
		.mockReturnValueOnce(page.promise)
		.mockResolvedValue({ items: [], total: 0 });

	const loading = mediaIndex.load();
	mediaIndex.add(fresh);
	mediaIndex.add(picked);
	expect(siteIndex.mediaPaths.has(fresh.path)).toBe(true);
	page.resolve({ items: [updated], total: 1 });
	expect(await loading).toBe(true);
	expect(mediaIndex.find(fresh.id)).toEqual(fresh);
	expect(siteIndex.mediaPaths.has(fresh.path)).toBe(true);
	expect(mediaIndex.items).toEqual([fresh, updated]);

	await mediaIndex.load();
	expect(mediaIndex.items).toEqual([]);
	expect(siteIndex.mediaPaths.has(fresh.path)).toBe(false);
});
