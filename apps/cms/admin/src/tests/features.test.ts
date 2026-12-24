import {
	type CommentListItem,
	type DeployRecord,
	limits,
	type Media,
	MISSING_MEDIA_HEADER,
} from '@bakablog/contract';
import { expect, it, vi } from 'vitest';
import { ApiError, createClient } from '../lib/api.ts';
import { canReply, comments } from '../lib/comments.svelte.ts';
import { friends } from '../lib/friends.svelte.ts';
import { mediaLibrary, uploadQueue } from '../lib/media.svelte.ts';
import { activityLog, backup, deployments, overview } from '../lib/operations.svelte.ts';
import { posts } from '../lib/posts.svelte.ts';
import {
	aboutPage,
	deploySettings,
	siteSettings,
	tokens,
	writingGuide,
} from '../lib/settings.svelte.ts';
import { PagedList, type Schedule } from '../lib/state.svelte.ts';
import { site } from './post.ts';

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

it('文章搜索、分类、标签和状态组合筛选，翻页固定已提交条件，重新筛选归零', async () => {
	const api = createClient();
	api.postList = vi.fn(async () => ({ items: [], total: 48 }));
	const { list } = posts(api, false, overview(api));
	const filters = { tag: '博客', status: 'draft', category: '技术', q: '图片' };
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
		category: '技术',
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

const comment: CommentListItem = {
	id: 'one',
	postTitle: null,
	postStatus: null,
	canSpamSource: true,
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

it('翻页在途全选不能把第一页的 20 条带到第二页批量删除', async () => {
	const api = createClient();
	const page = (n: number) => ({
		items: Array.from({ length: 20 }, (_, i) => ({ ...comment, id: `${n}-${i}` })),
		total: 40,
	});
	const gate = Promise.withResolvers<ReturnType<typeof page>>();
	api.commentList = vi.fn().mockResolvedValueOnce(page(1)).mockReturnValue(gate.promise);
	api.commentBatchDelete = vi.fn().mockResolvedValue({ count: 20 });
	api.stats = vi.fn().mockResolvedValue({ pendingComments: 20 });
	const model = comments(api, overview(api));
	await model.apply();
	const loading = model.go(2);
	model.selectAll(true);
	expect.soft(model.selected).toEqual([]);
	gate.resolve(page(2));
	await loading;
	expect(model.list.page).toBe(2);
	await model.remove();
	expect(api.commentBatchDelete).not.toHaveBeenCalled();
	expect(model.selected).toEqual([]);
	model.selectAll(true);
	expect(model.everyone).toBe(true);
	await model.remove();
	expect(api.commentBatchDelete).toHaveBeenCalledExactlyOnceWith({
		ids: page(2).items.map(({ id }) => id),
	});
});

it('逐条与键盘选择共用加载锁，刷新成功清空，混入外页 ID 时拒绝整批操作', async () => {
	const api = createClient();
	const page = { items: [comment, { ...comment, id: 'two' }], total: 2 };
	api.commentList = vi.fn().mockResolvedValue(page);
	api.commentBatchStatus = vi.fn();
	api.commentBatchDelete = vi.fn();
	const model = comments(api, overview(api));
	await model.apply();
	model.select('one', true);
	const loading = model.list.load();
	model.select('two', true);
	expect(model.selected).toEqual(['one']);
	const pending = [model.approve(), model.reject(), model.remove()];
	await loading;
	await Promise.all(pending);
	expect(model.selected).toEqual([]);
	model.selectAll(true);
	model.list.items = [comment, { ...comment, id: 'three' }];
	expect(model.everyone).toBe(false);
	await model.approve();
	await model.reject();
	await model.remove();
	expect(api.commentBatchStatus).not.toHaveBeenCalled();
	expect(api.commentBatchDelete).not.toHaveBeenCalled();
});

it('回复限于有公开楼层的已批准读者留言，文章必须仍在发布中', () => {
	const guest = { ...comment, status: 'approved' as const, floor: 1, canSpamSource: false };
	const post = { ...guest, postId: 'post', postStatus: 'published' as const };
	expect(canReply(guest)).toBe(true);
	expect(canReply(post)).toBe(true);
	expect(canReply({ ...post, parentId: 'root', floor: null })).toBe(false);
	expect(canReply({ ...guest, isOwner: true })).toBe(false);
	expect(canReply({ ...guest, status: 'pending' })).toBe(false);
	for (const postStatus of ['draft', 'scheduled', 'trashed', null] as const)
		expect(canReply({ ...post, postStatus })).toBe(false);
});

it('写到一半的回复按留言记着，刷新、翻页与审核别的留言都不丢，处理掉那条才作废', async () => {
	const api = createClient();
	const guest = { ...comment, status: 'approved' as const, floor: 1 };
	const pages = [[guest, { ...guest, id: 'two' }], [{ ...guest, id: 'three' }]];
	api.commentList = vi.fn(async (query) => ({
		items: pages[query?.offset ? 1 : 0] ?? [],
		total: 21,
	}));
	api.stats = vi.fn().mockResolvedValue({ pendingComments: 0 });
	api.commentStatus = vi.fn();
	api.commentReply = vi
		.fn<typeof api.commentReply>()
		.mockRejectedValueOnce(new ApiError(409, 'conflict', '文章已经撤下'));
	api.commentDelete = vi.fn().mockResolvedValue({ count: 1 });
	const model = comments(api, overview(api));
	await model.apply();
	model.startReply('one');
	model.body = '写到一半';
	expect(model.unsent).toBe(true);
	await model.apply();
	await model.moderate('two', 'pending');
	expect(model.replyTo).toBe('one');
	expect(model.body).toBe('写到一半');
	model.startReply('two');
	expect(model.body).toBe('');
	model.body = '另一条';
	await model.go(2);
	expect(model.replyTo).toBeNull();
	await model.go(1);
	expect(['one', 'two', 'three'].map(model.drafted)).toEqual([true, true, false]);

	model.startReply('one');
	expect(await model.reply()).toBe(false);
	expect(model.sending.error?.message).toBe('文章已经撤下');
	expect(model.action.error).toBeNull();
	expect(model.body).toBe('写到一半');
	model.startReply(null);
	expect(model.sending.error).toBeNull();
	model.startReply('one');
	expect(await model.reply()).toBe(true);
	expect(api.commentReply).toHaveBeenLastCalledWith('one', { body: '写到一半' });
	expect(model.replyTo).toBeNull();
	expect(model.drafted('one')).toBe(false);

	await model.moderate('two', 'spam');
	expect(model.unsent).toBe(false);
	model.startReply('two');
	model.body = '再写';
	await model.remove('two');
	expect(model.unsent).toBe(false);
});

it('操作记录重新筛选失败时保留原页、总数及错误原因，并提示结果仍属上次查询', async () => {
	const send = vi.fn().mockImplementation(() =>
		Response.json({
			items: [
				{
					id: 'a',
					actor: '站主',
					subject: '',
					subjectId: null,
					action: 'auth.login',
					createdAt: time,
				},
			],
			total: 101,
		}),
	);
	const log = activityLog(createClient({ fetch: send }));
	await log.apply();
	await log.go(3);
	log.filters.q = '海'.repeat(limits.search + 1);
	expect(await log.apply()).toBe(false);
	expect(log.error?.message).toContain('上次成功查询');
	expect(log.fields.q).toBeTruthy();
	expect(send).toHaveBeenCalledTimes(2);
	expect(log).toMatchObject({ page: 3, total: 101, items: [{ id: 'a' }] });
	send.mockRejectedValueOnce(new Error());
	log.filters.q = '海';
	expect(await log.apply()).toBe(false);
	expect(log.error).toMatchObject({
		code: 'network',
		message: expect.stringContaining('上次成功查询'),
	});
	await log.apply();
	expect(log.error).toBeNull();
	expect(log.page).toBe(1);
});

it('某篇文章未选定或清空时保留选项，按全部来源查询', async () => {
	const api = createClient();
	api.commentList = vi.fn(async () => ({ items: [], total: 0 }));
	const model = comments(api, overview(api));
	model.list.filters.status = 'pending';
	model.owner = 'guestbook';
	await model.apply();
	model.owner = 'post';
	const all = { status: 'pending', limit: 20, offset: 0 };
	expect(await model.apply()).toBe(true);
	expect(model.owner).toBe('post');
	expect(model.list.filters.postId).toBeUndefined();
	expect(api.commentList).toHaveBeenLastCalledWith(all);

	model.postId = 'post';
	await model.apply();
	expect(api.commentList).toHaveBeenLastCalledWith({ ...all, postId: 'post' });
	model.postId = '';
	await model.apply();
	expect(model.owner).toBe('post');
	expect(model.list.filters.postId).toBeUndefined();
	expect(api.commentList).toHaveBeenLastCalledWith(all);
});

it('批量审核保留失败选择，成功刷新角标，以服务端级联删除数量为准', async () => {
	const api = createClient();
	api.commentList = vi.fn(async () => ({ items: [comment, { ...comment, id: 'two' }], total: 2 }));
	api.stats = vi.fn().mockResolvedValue({ pendingComments: 8 });
	api.commentBatchDelete = vi
		.fn<typeof api.commentBatchDelete>()
		.mockRejectedValueOnce(new ApiError(404, 'not_found', '已删除'))
		.mockResolvedValueOnce({ count: 5 });
	const summary = overview(api);
	const model = comments(api, summary);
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
	expect(summary.stats?.pendingComments).toBe(8);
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

it('删除被拒时留着服务端说的原因，并重查用在哪里', async () => {
	const api = createClient();
	const items = [{ kind: 'post', id: 'a', label: '海边', trashed: false } as const];
	api.mediaUsage = vi.fn(async () => ({ items }));
	api.mediaDelete = vi
		.fn()
		.mockRejectedValue(new ApiError(409, 'conflict', '还有地方在用这张图：《海边》'));
	const library = mediaLibrary(api);
	expect(library.references).toBeNull();
	await library.remove('media');
	expect(library.action.error?.message).toContain('《海边》');
	expect(library.selected).toBe('media');
	expect(library.references).toEqual(items);
});

it('友链表单错误使用契约原路径，不提交无效内容', async () => {
	const send = vi.fn();
	const api = createClient({ fetch: send });
	const { edit } = friends(api, overview(api));
	await edit.save();
	expect(edit.action.fields.name).toBeTruthy();
	edit.reset();
	expect(edit.action.error).toBeNull();
	expect(send).not.toHaveBeenCalled();
});

it('处理友链申请时只锁这一条，成功后刷新申请、友链与概况，失败保留申请', async () => {
	const api = createClient();
	const application = {
		id: 'a',
		name: '来访博客',
		url: 'https://example.com/',
		avatarUrl: null,
		description: '',
		email: null,
		createdAt: time,
	};
	const gate = Promise.withResolvers<never>();
	api.friendApplicationList = vi.fn().mockResolvedValue({ items: [application] });
	api.friendList = vi.fn().mockResolvedValue({ items: [] });
	api.stats = vi.fn();
	api.friendApplicationApprove = vi.fn(() => gate.promise);
	api.friendApplicationReject = vi.fn().mockResolvedValue(undefined);
	const model = friends(api, overview(api));
	await model.applications.load();
	const failed = model.approve(application);
	expect(model.busy).toBe('a');
	gate.reject(new ApiError(404, 'not_found', '这条申请已处理'));
	expect(await failed).toBe(false);
	expect(model.busy).toBeNull();
	expect(model.review.error?.message).toBe('这条申请已处理');
	expect(model.applications.items).toHaveLength(1);
	expect(api.stats).not.toHaveBeenCalled();
	vi.mocked(api.friendApplicationList).mockResolvedValue({ items: [] });
	expect(await model.reject(application)).toBe(true);
	expect(model.applications.items).toEqual([]);
	expect(api.friendList).toHaveBeenCalledOnce();
	expect(api.stats).toHaveBeenCalledOnce();
});

it('关于页冲突时保留输入，可以覆盖；保存途中接着写的字仍算未保存', async () => {
	const api = createClient();
	const about = (version: number, body: string) => ({ version, body, updatedAt: time });
	api.aboutGet = vi.fn().mockResolvedValue(about(1, '原文'));
	const gate = Promise.withResolvers<ReturnType<typeof about>>();
	api.aboutUpdate = vi
		.fn<typeof api.aboutUpdate>()
		.mockRejectedValueOnce(new ApiError(409, 'conflict', '冲突', {}, 4))
		.mockReturnValueOnce(gate.promise);
	const model = aboutPage(api);
	await model.load();
	if (!model.form) throw new Error('缺少正文');
	model.form.body = '我的';
	expect(await model.save()).toBe(false);
	expect(model.conflict).toBe(true);
	expect(model.form.body).toBe('我的');
	const saving = model.overwrite();
	model.form.body = '我的，接着写';
	gate.resolve(about(5, '我的'));
	expect(await saving).toBe(true);
	expect(api.aboutUpdate).toHaveBeenLastCalledWith({ body: '我的', expectedVersion: 4 });
	expect(model.current?.version).toBe(5);
	expect(model.conflict).toBe(false);
	expect(model.form?.body).toBe('我的，接着写');
	expect(model.dirty).toBe(true);
	expect(model.saved).toBe(false);
	model.reset();
	expect(model.form?.body).toBe('我的');
	expect(model.dirty).toBe(false);
	expect(api.aboutGet).toHaveBeenCalledOnce();
});

it('选了覆盖之后再遇到别的错，改好接着存，不会又说一遍冲突；重新载入则回到对方的内容', async () => {
	const api = createClient();
	const stored = (version: number, hookUrl: string | null) => ({
		version,
		hookUrl,
		autoDeploy: false,
	});
	api.deploySettingsGet = vi
		.fn()
		.mockResolvedValueOnce(stored(1, null))
		.mockResolvedValueOnce(stored(9, 'https://hooks.example.com/theirs'));
	const conflict = (version: number) => new ApiError(409, 'conflict', '冲突', {}, version);
	const update = vi
		.fn<typeof api.deploySettingsUpdate>()
		.mockRejectedValueOnce(conflict(3))
		.mockRejectedValueOnce(new ApiError(400, 'invalid_input', '不允许', { hookUrl: '来源无效' }))
		.mockResolvedValueOnce(stored(4, 'https://hooks.example.com/mine'))
		.mockRejectedValueOnce(conflict(9));
	api.deploySettingsUpdate = update;
	const model = deploySettings(api);
	await model.load();
	if (!model.form) throw new Error('缺少设置');
	model.form.hookUrl = 'https://elsewhere.example.com';
	await model.save();
	expect(model.conflict).toBe(true);
	await model.overwrite();
	expect(model.conflict).toBe(false);
	expect(model.saving.fields.hookUrl).toBe('来源无效');
	model.form.hookUrl = 'https://hooks.example.com/mine';
	expect(await model.save()).toBe(true);
	model.form.autoDeploy = true;
	await model.save();
	expect(update.mock.calls.map(([data]) => data.expectedVersion)).toEqual([1, 3, 3, 4]);
	expect(model.conflict).toBe(true);
	expect(await model.load()).toBe(true);
	expect(model.form).toEqual({ hookUrl: 'https://hooks.example.com/theirs', autoDeploy: false });
	expect([model.conflict, model.dirty, model.saving.error]).toEqual([false, false, null]);
});

it('分类改名带上原来的名字，新加的、去掉的与名字没变的不算', async () => {
	const api = createClient();
	api.siteSettingsGet = vi.fn(async () => ({ ...site, categories: ['生活', '技术', '随笔'] }));
	api.siteSettingsUpdate = vi.fn<typeof api.siteSettingsUpdate>(
		async ({ expectedVersion, categoryRenames: _, ...data }) => ({
			...site,
			...data,
			categories: data.categories.map((name) => name.trim()),
			version: expectedVersion + 1,
		}),
	);
	const model = siteSettings(api).site;
	await model.load();
	if (!model.form) throw new Error('缺少设置');
	const [life, tech] = model.form.categories;
	if (!life || !tech) throw new Error('缺少分类');
	life.name = ' 日常 ';
	model.form.categories = [tech, life, { name: '随笔', from: null }];
	expect(model.dirty).toBe(true);
	expect(await model.save()).toBe(true);
	expect(api.siteSettingsUpdate).toHaveBeenLastCalledWith(
		expect.objectContaining({
			expectedVersion: 1,
			categories: ['技术', ' 日常 ', '随笔'],
			categoryRenames: { 生活: '日常' },
		}),
	);
	// 存好之后以新名字为准，再存一次不会重复改名。
	expect(model.dirty).toBe(false);
	await model.save();
	expect(api.siteSettingsUpdate).toHaveBeenLastCalledWith(
		expect.objectContaining({ expectedVersion: 2, categoryRenames: {} }),
	);
});

it('设置没存上时重试只再存一次，放弃修改回到上次保存的内容，都不重新读取', async () => {
	const api = createClient();
	api.deploySettingsGet = vi.fn(async () => ({ version: 1, autoDeploy: false, hookUrl: null }));
	api.deploySettingsUpdate = vi
		.fn<typeof api.deploySettingsUpdate>()
		.mockRejectedValueOnce(new ApiError(0, 'network', '网络请求失败'))
		.mockImplementation(async ({ expectedVersion, ...data }) => ({
			...data,
			version: expectedVersion + 1,
		}));
	const settings = deploySettings(api);
	await settings.load();
	if (!settings.form) throw new Error('缺少设置');
	settings.form.autoDeploy = true;
	expect(await settings.save()).toBe(false);
	expect(settings.form.autoDeploy).toBe(true);
	expect(await settings.save()).toBe(true);
	expect(settings.saved).toBe(true);
	settings.form.autoDeploy = false;
	settings.reset();
	expect(settings.form.autoDeploy).toBe(true);
	// 放弃之后接着改，不能连「上次保存的内容」一起改掉。
	settings.form.autoDeploy = false;
	settings.reset();
	expect(settings.form.autoDeploy).toBe(true);
	expect(api.deploySettingsGet).toHaveBeenCalledOnce();
});

it('令牌必须选权限，部署表单保留服务端字段错误，约定只发送可写部分', async () => {
	const api = createClient();
	const access = tokens(api);
	access.form.name = '测试';
	await access.create();
	expect(access.action.fields.scopes).toBeTruthy();
	expect(access.created).toBeNull();
	api.deploySettingsGet = async () => ({ version: 1, autoDeploy: false, hookUrl: null });
	api.deploySettingsUpdate = vi
		.fn()
		.mockRejectedValue(new ApiError(400, 'invalid_input', '不允许', { hookUrl: '来源无效' }));
	const settings = deploySettings(api);
	await settings.load();
	await settings.save();
	expect(settings.saving.fields.hookUrl).toBe('来源无效');
	expect(settings.loading.error).toBeNull();
	const guide = { version: 1, conventions: '约定', syntax: '只读', tags: [], categories: [] };
	api.writingGuideGet = async () => guide;
	api.writingGuideUpdate = vi.fn(async () => guide);
	const writing = writingGuide(api);
	await writing.load();
	await writing.save();
	expect(writing.saved).toBe(true);
	if (writing.form) writing.form.conventions = '新约定';
	expect(writing.saved).toBe(false);
	expect(api.writingGuideUpdate).toHaveBeenCalledExactlyOnceWith({
		conventions: '约定',
		expectedVersion: 1,
	});
});

it('部署钩子的状态只采用最新查询，读不到时回到未知，不影响部署记录', async () => {
	const api = createClient();
	const slow = Promise.withResolvers<never>();
	api.deploySettingsGet = vi
		.fn()
		.mockReturnValueOnce(slow.promise)
		.mockResolvedValue({ version: 1, autoDeploy: false, hookUrl: null });
	api.deployList = vi.fn(async () => ({ items: [] }));
	const model = deployments(api, overview(api));
	const previous = model.loadStatus();
	await model.loadStatus();
	slow.reject(new Error());
	await previous;
	expect(model.hooked).toBe(false);
	vi.mocked(api.deploySettingsGet).mockResolvedValue({
		version: 2,
		autoDeploy: true,
		hookUrl: 'https://example.com/',
	});
	await model.loadStatus();
	expect(model.hooked).toBe(true);
	vi.mocked(api.deploySettingsGet).mockRejectedValueOnce(new Error());
	await model.loadStatus();
	expect(model.hooked).toBeNull();
	expect(api.deployList).not.toHaveBeenCalled();
	expect(model.list.error).toBeNull();
});

it('部署进行时刷新，禁止重复触发，请求结束后停止，区分钩子拒绝与网络异常', async () => {
	const api = createClient();
	const gate = Promise.withResolvers<DeployRecord>();
	api.deployTrigger = vi.fn(() => gate.promise);
	api.deployList = vi.fn(async () => ({ items: [] }));
	api.stats = vi.fn();
	let tick = () => {};
	const cancel = vi.fn();
	const clock: Schedule = (action, delay) => {
		expect(delay).toBe(2000);
		tick = action;
		return cancel;
	};
	const deploy = deployments(api, overview(api), clock);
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
	const summary = overview(api);
	await summary.load();
	expect(summary.task.error?.code).toBe('network');
	expect(summary.stats).toBeNull();
	const download = vi.fn();
	const model = backup(api, download);
	await model.download();
	expect(model.task.error?.code).toBe('network');
	expect(download).not.toHaveBeenCalled();
});

it('备份缺了媒体文件时说出缺几个，下一份齐全就不再提', async () => {
	const missing = ['2', '0'];
	const api = createClient({
		fetch: async () =>
			new Response('zip', {
				headers: {
					'Content-Type': 'application/zip',
					[MISSING_MEDIA_HEADER]: missing.shift() ?? '',
				},
			}),
	});
	const download = vi.fn();
	const model = backup(api, download);
	expect(model.missing).toBe(0);
	await model.download();
	expect(model.missing).toBe(2);
	expect(await download.mock.lastCall?.[0].text()).toBe('zip');
	await model.download();
	expect(model.missing).toBe(0);
});
