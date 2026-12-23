// @vitest-environment happy-dom

import type { Media, MediaUsage } from '@bakablog/contract';
import { flushSync, mount, unmount } from 'svelte';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import MediaDetail from '../components/media/MediaDetail.svelte';
import { confirmation } from '../components/ui/overlays.svelte.ts';
import { ApiError, createClient } from '../lib/api.ts';
import { mediaLibrary } from '../lib/media.svelte.ts';
import { motionStage, resetStage } from './motion-stage.ts';

const item: Media = {
	id: 'image',
	filename: '海边.png',
	mime: 'image/png',
	size: 10,
	width: 1,
	height: 1,
	path: '/media/image/海边.png',
	sha256: '0'.repeat(64),
	createdAt: '2026-01-01T00:00:00Z',
};
const use = (kind: MediaUsage['kind'], label: string, more = {}): MediaUsage => ({
	kind,
	id: kind === 'post' || kind === 'revision' ? label : null,
	label,
	trashed: false,
	...more,
});
let app: ReturnType<typeof mount> | undefined;
beforeEach(() => {
	motionStage();
});
afterEach(async () => {
	confirmation.current?.settle(false);
	if (app) await unmount(app);
	app = undefined;
	resetStage();
});

async function open(items: MediaUsage[]) {
	const api = createClient();
	const usage = vi.fn(async () => ({ items }));
	api.mediaUsage = usage;
	api.mediaList = vi.fn(async () => ({ items: [], total: 0 }));
	const drop = vi.fn(async () => {});
	api.mediaDelete = drop;
	const model = mediaLibrary(api);
	await model.inspect(item.id);
	app = mount(MediaDetail, { target: document.body, props: { item, model } });
	flushSync();
	const press = async () => {
		const button = [...document.querySelectorAll('button')].find((node) =>
			node.textContent.includes('删除这张图'),
		);
		const before = usage.mock.calls.length;
		button?.click();
		await vi.waitFor(() => expect(usage.mock.calls.length).toBe(before + 1));
		await vi.waitFor(() => expect(model.usage.busy).toBe(false));
		await Promise.resolve();
		flushSync();
	};
	const said = () => document.body.textContent.replace(/\s+/g, ' ');
	return { model, usage, drop, press, said };
}

it('用在哪里逐处写明并能过去，在回收站里的去回收站', async () => {
	await open([
		use('post', '海边'),
		use('post', '旧稿', { trashed: true }),
		use('about', '关于页'),
		use('settings', '作者头像'),
		use('revision', '雨天'),
	]);
	const rows = [...document.querySelectorAll('.refs li')].map((row) => [
		row.textContent.replace(/\s+/g, ' ').trim(),
		row.querySelector('a')?.getAttribute('href'),
	]);
	expect(rows).toEqual([
		['文章 海边', '/posts/%E6%B5%B7%E8%BE%B9'],
		['文章 旧稿 回收站', '/trash'],
		['页面 关于页', '/about'],
		['设置 作者头像', '/settings'],
		['历史版本 雨天', '/posts/%E9%9B%A8%E5%A4%A9/revisions'],
	]);
});

it('还有地方在用时不问也不删，换掉之后再点就按最新的情况来', async () => {
	const { model, usage, drop, press, said } = await open([]);
	expect(said()).toContain('没有地方用到它');
	// 打开之后别处用上了它：点删除时重查才知道。
	usage.mockResolvedValueOnce({ items: [use('post', '海边'), use('revision', '雨天')] });
	await press();
	expect(confirmation.current).toBeNull();
	expect(said()).toContain('还有 1 处在用这张图');
	// 重新选中这张也会重查，用处没了提示就收起。
	await model.inspect(item.id);
	flushSync();
	expect(said()).not.toContain('处在用这张图');
	await press();
	expect(confirmation.current?.message).toBe('文件会从媒体库删掉，不能恢复。');
	confirmation.current?.settle(true);
	await vi.waitFor(() => expect(drop).toHaveBeenCalledExactlyOnceWith(item.id, {}));
});

it('只剩历史版本里还有时说清是哪几篇，确认了才照删', async () => {
	const { drop, press } = await open(['甲', '乙', '丙', '丁'].map((name) => use('revision', name)));
	await press();
	expect(confirmation.current?.message).toMatch(/^《甲》、《乙》、《丙》等 4 篇的历史版本里还有/);
	confirmation.current?.settle(false);
	await Promise.resolve();
	expect(drop).not.toHaveBeenCalled();
	await press();
	confirmation.current?.settle(true);
	await vi.waitFor(() =>
		expect(drop).toHaveBeenCalledExactlyOnceWith(item.id, { history: 'ignore' }),
	);
});

it('没查到用在哪里时不往下删，可以重试', async () => {
	const { usage, drop, press, said } = await open([]);
	usage.mockRejectedValueOnce(new ApiError(0, 'network', '网络请求失败'));
	await press();
	expect(confirmation.current).toBeNull();
	expect(said()).toContain('重试');
	expect(drop).not.toHaveBeenCalled();
});
