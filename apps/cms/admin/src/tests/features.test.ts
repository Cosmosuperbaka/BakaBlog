import type { CommentListItem, DeployRecord, Media } from '@bakablog/contract';
import { expect, it, vi } from 'vitest';
import { ApiError, createClient } from '../lib/api.ts';
import { albums, friends, notes, pages, projects, tags } from '../lib/catalog.svelte.ts';
import { comments, pendingCount } from '../lib/comments.svelte.ts';
import { mediaLibrary, uploadQueue } from '../lib/media.svelte.ts';
import { backup, dashboard, deployments } from '../lib/operations.svelte.ts';
import { posts } from '../lib/posts.svelte.ts';
import { deploySettings, tokens, writingGuide } from '../lib/settings.svelte.ts';
import { PagedList, type Schedule } from '../lib/state.svelte.ts';

const time = '2026-01-01T00:00:00Z';
const image: Media = {
	id: 'image',
	filename: 'a.png',
	mime: 'image/png',
	size: 10,
	width: 1,
	height: 1,
	path: '/media/image/a.png',
	sha256: '0'.repeat(64),
	createdAt: time,
};

it('文章搜索、栏目、标签和状态组合筛选，翻页固定已提交条件，重新筛选归零', async () => {
	const api = createClient();
	api.postList = vi.fn(async () => ({ items: [], total: 48 }));
	const { list } = posts(api);
	const filters = { tag: '博客', status: 'draft', channel: 'tech', q: '图片' };
	Object.assign(list.filters, filters);
	await list.apply();
	expect(list.pages).toBe(3);
	list.filters.q = '';
	await list.go(3);
	expect(api.postList).toHaveBeenLastCalledWith({ ...filters, limit: 20, offset: 40 });
	await list.apply();
	expect(list.page).toBe(1);
	expect(api.postList).toHaveBeenLastCalledWith({
		tag: '博客',
		status: 'draft',
		channel: 'tech',
		limit: 20,
		offset: 0,
	});
});

it('过时响应不覆盖新列表，删除末页最后一条回到有数据的页', async () => {
	const slow = Promise.withResolvers<{ items: number[]; total: number }>();
	const read = vi
		.fn()
		.mockReturnValueOnce(slow.promise)
		.mockResolvedValueOnce({ items: [1], total: 21 })
		.mockResolvedValueOnce({ items: [], total: 20 })
		.mockResolvedValueOnce({ items: [2], total: 20 });
	const list = new PagedList(read);
	const previous = list.load();
	await list.load();
	slow.resolve({ items: [3], total: 56 });
	await previous;
	expect(list.items).toEqual([1]);
	await list.go(2);
	expect(list.items).toEqual([2]);
	expect(list.page).toBe(1);
	expect(read).toHaveBeenLastCalledWith({ offset: 0, limit: 20 });
});

it('批量审核保留失败选择，成功刷新角标，以服务端级联删除数量为准', async () => {
	const api = createClient();
	const comment: CommentListItem = {
		id: 'one',
		postTitle: null,
		parentNickname: null,
		floor: null,
		body: '留言',
		postId: null,
		status: 'pending',
		nickname: '访客',
		parentId: null,
		isOwner: false,
		createdAt: time,
		website: null,
	};
	api.commentList = vi.fn(async () => ({ items: [comment, { ...comment, id: 'two' }], total: 2 }));
	api.commentPendingCount = vi.fn(async () => ({ count: 8 }));
	api.commentBatchDelete = vi
		.fn<typeof api.commentBatchDelete>()
		.mockRejectedValueOnce(new ApiError(404, 'not_found', '已删除'))
		.mockResolvedValueOnce({ count: 5 });
	const badge = pendingCount(api);
	const model = comments(api, badge);
	model.owner = 'post';
	model.postId = 'post';
	model.list.filters.status = 'pending';
	await model.apply();
	expect(api.commentList).toHaveBeenLastCalledWith({
		limit: 20,
		offset: 0,
		postId: 'post',
		status: 'pending',
	});
	model.owner = 'guestbook';
	await model.apply();
	expect(api.commentList).toHaveBeenLastCalledWith({
		limit: 20,
		offset: 0,
		guestbook: 'true',
		status: 'pending',
	});
	model.selectAll(true);
	await model.remove();
	expect(model.selected).toEqual(['one', 'two']);
	expect(model.action.error?.status).toBe(404);
	await model.remove();
	expect(api.commentBatchDelete).toHaveBeenLastCalledWith({ ids: ['one', 'two'] });
	expect(model.result).toEqual({ kind: 'deleted', count: 5 });
	expect(model.selected).toEqual([]);
	expect(badge.count).toBe(8);
	model.selectAll(true);
	await model.go(1);
	expect(model.selected).toEqual([]);
});

it('队列串行，取消传输中和等待中的文件，失败后继续，支持追加和清理', async () => {
	const refresh = vi.fn();
	const calls: string[] = [];
	const queue = uploadQueue(async (file, options) => {
		calls.push(file.name);
		if (file.name === 'first') {
			options?.progress?.(0.45);
			return new Promise((_, reject) =>
				options?.signal?.addEventListener('abort', () => reject(new Error('已取消'))),
			);
		}
		if (file.name === 'bad') throw new ApiError(413, 'payload_too_large', '太大');
		return image;
	}, refresh);
	const file = (name: string) => new File(['x'], name);
	const pending = queue.enqueue(['first', 'skip', 'bad'].map(file));
	expect(queue.items[0]?.progress).toBe(0.45);
	expect(queue.items[1]?.status).toBe('queued');
	queue.items[1]?.cancel();
	queue.items[0]?.cancel();
	queue.enqueue([file('last')]);
	await pending;
	expect(calls).toEqual(['first', 'bad', 'last']);
	expect(queue.items.map((item) => item.status)).toEqual([
		'cancelled',
		'cancelled',
		'failed',
		'done',
	]);
	expect(queue.items[2]?.error?.status).toBe(413);
	expect(queue.items[3]?.progress).toBe(1);
	expect(queue.items[3]?.media).toBe(image);
	expect(refresh).toHaveBeenCalledTimes(1);
	queue.clear();
	expect(queue.items).toHaveLength(0);
});

it('媒体冲突保留服务端提供的历史引用原因，不假定当前引用列表完整', async () => {
	const api = createClient();
	api.mediaUsage = vi.fn(async () => ({ items: [] }));
	api.mediaDelete = vi
		.fn()
		.mockRejectedValue(new ApiError(409, 'conflict', '媒体正在被引用：文章历史修订'));
	const library = mediaLibrary(api);
	await library.remove('media');
	expect(library.action.error?.message).toContain('历史修订');
	expect(library.selected).toBe('media');
	expect(library.references).toEqual([]);
});

it('图片和照片的增删排序，表单错误使用契约原路径，不提交无效内容', async () => {
	const send = vi.fn();
	const api = createClient({ fetch: send });
	const album = albums(api);
	album.addPhoto();
	const first = album.edit.form.photos[0];
	if (!first) throw new Error('未添加照片');
	first.mediaId = 'first';
	album.addPhoto();
	album.movePhoto(0, 1);
	expect(album.edit.form.photos[1]?.mediaId).toBe('first');
	await album.edit.save();
	expect(album.edit.action.fields['photos.0.mediaId']).toBeTruthy();
	album.removePhoto(0);
	expect(album.edit.form.photos[0]?.mediaId).toBe('first');
	const note = notes(api);
	note.addImage();
	note.addImage();
	note.moveImage(1, 0);
	note.removeImage(1);
	await note.edit.save();
	expect(note.edit.action.fields['images.0.mediaId']).toBeTruthy();
	const page = pages(api);
	page.edit.form.slug = 'admin';
	await page.edit.save();
	expect(page.edit.action.fields.slug).toBeTruthy();
	for (const model of [friends(api), projects(api)]) {
		await model.edit.save();
		expect(model.edit.action.fields.name).toBeTruthy();
		model.edit.reset();
		expect(model.edit.action.error).toBeNull();
	}
	const labels = tags(api);
	await labels.rename();
	expect(labels.action.fields.from).toBeTruthy();
	expect(send).not.toHaveBeenCalled();
});

it('令牌必须选权限，部署表单保留服务端字段错误，约定只发送可写部分', async () => {
	const api = createClient();
	const access = tokens(api);
	access.form.name = '测试';
	await access.create();
	expect(access.action.fields.scopes).toBeTruthy();
	expect(access.secret).toBeNull();
	api.deploySettingsGet = async () => ({ autoDeploy: false, hookUrl: null });
	api.deploySettingsUpdate = vi
		.fn()
		.mockRejectedValue(new ApiError(400, 'invalid_input', '不允许', { hookUrl: '来源无效' }));
	const settings = deploySettings(api);
	await settings.load();
	await settings.save();
	expect(settings.task.fields.hookUrl).toBe('来源无效');
	const guide = { conventions: '约定', syntax: '只读', tags: [], series: [], channels: [] };
	api.writingGuideGet = async () => guide;
	api.writingGuideUpdate = vi.fn(async () => guide);
	const writing = writingGuide(api);
	await writing.load();
	await writing.save();
	expect(writing.saved).toBe(true);
	if (writing.form) writing.form.conventions = '新约定';
	expect(writing.saved).toBe(false);
	expect(api.writingGuideUpdate).toHaveBeenCalledExactlyOnceWith({ conventions: '约定' });
});

it('部署进行时刷新，禁止重复触发，请求结束后停止，区分钩子拒绝与网络异常', async () => {
	const api = createClient();
	const gate = Promise.withResolvers<DeployRecord>();
	api.deployTrigger = vi.fn(() => gate.promise);
	api.deployList = vi.fn(async () => ({ items: [] }));
	let tick = () => {};
	const cancel = vi.fn();
	const clock: Schedule = (action) => {
		tick = action;
		return cancel;
	};
	const deploy = deployments(api, clock);
	const pending = deploy.trigger();
	await tick();
	expect(deploy.action.busy).toBe(true);
	expect(await deploy.trigger()).toBe(false);
	expect(api.deployList).toHaveBeenCalledTimes(1);
	gate.resolve({
		id: 'record',
		actor: '站主',
		createdAt: time,
		trigger: 'manual',
		message: '失败',
		httpStatus: 503,
		ok: false,
	});
	await pending;
	expect(deploy.last?.ok).toBe(false);
	expect(deploy.action.error).toBeNull();
	expect(cancel).toHaveBeenCalledTimes(1);
	expect(api.deployList).toHaveBeenCalledTimes(2);
});

it('概览与备份失败不伪造结果', async () => {
	const api = createClient({
		fetch: async () => {
			throw new Error();
		},
	});
	const overview = dashboard(api);
	await overview.load();
	expect(overview.task.error?.code).toBe('network');
	expect(overview.stats).toBeNull();
	const download = vi.fn();
	const model = backup(api, download);
	await model.download();
	expect(model.task.error?.code).toBe('network');
	expect(download).not.toHaveBeenCalled();
});
