import { randomBytes, randomUUID } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { buildPath, exportSnapshotSchema, type RouteName, routes } from '@bakablog/contract';
import { expect, it, onTestFinished, vi } from 'vitest';
import { createApp } from '../../../server/src/app.ts';
import { hashPassword } from '../../../server/src/password.ts';
import { ApiError, createClient, type Transport } from '../lib/api.ts';
import { comments } from '../lib/comments.svelte.ts';
import { friends } from '../lib/friends.svelte.ts';
import { mediaLibrary } from '../lib/media.svelte.ts';
import { activityLog, backup, deployments, overview } from '../lib/operations.svelte.ts';
import { postEditor } from '../lib/post-editor.svelte.ts';
import { posts } from '../lib/posts.svelte.ts';
import {
	aboutPage,
	deploySettings,
	siteSettings,
	tokens,
	writingGuide,
} from '../lib/settings.svelte.ts';
import { localBackups } from './storage.ts';

async function adminFixture() {
	const { data: backups } = localBackups();
	onTestFinished(() => {
		vi.unstubAllGlobals();
	});
	const db = new DatabaseSync(':memory:');
	const mediaDir = mkdtempSync(join(tmpdir(), 'bakablog-admin-'));
	const origin = 'https://example.com';
	const readerOrigin = 'https://blog.example.com';
	const hook = 'https://hooks.example.com';
	const password = '仅用于联调';
	const upstream = vi.fn(async () => new Response(null, { status: 202 }));
	const app = createApp({
		db,
		mediaDir,
		now: () => new Date('2026-01-01T00:00:00Z'),
		newId: randomUUID,
		randomBytes,
		fetch: upstream,
		schedule: () => () => {},
		config: {
			url: origin,
			readerOrigin,
			production: true,
			staticDir: join(import.meta.dirname, '../..'),
			commentHashKey: randomBytes(32).toString('hex'),
			passwordHash: await hashPassword(password, { N: 2 ** 10, r: 8, p: 1 }),
			hookOrigins: [hook],
		},
	});
	onTestFinished(async () => {
		await app.close();
		db.close();
		rmSync(mediaDir, { recursive: true, force: true });
	});
	const deepLink = await app.request('/posts/one/revisions/two');
	expect(deepLink.status).toBe(200);
	expect(deepLink.headers.get('content-security-policy')).toContain("connect-src 'self'");
	expect(await deepLink.text()).toContain('<div id="app">');
	let cookie = '';
	const seen = new Set<string>();
	const transport: Transport = async (path, init) => {
		const headers = new Headers(init.headers);
		const reader = [buildPath('commentSubmit'), buildPath('friendApply')].includes(path);
		if (init.method !== 'GET') headers.set('Origin', reader ? readerOrigin : origin);
		if (!reader && cookie) headers.set('Cookie', cookie);
		const response = await app.request(
			path,
			{ ...init, headers },
			{ incoming: { socket: { remoteAddress: '192.0.2.1' } } },
		);
		const header = response.headers.get('set-cookie');
		if (header) cookie = header.split(';')[0] ?? '';
		if (response.ok) {
			for (const [name, route] of Object.entries(routes)) {
				if (
					route.method === init.method &&
					new RegExp(`^${route.path.replace(/:\w+/g, '[^/]+')}$`).test(
						new URL(path, origin).pathname,
					)
				)
					seen.add(name);
			}
		}
		return response;
	};
	const api = createClient({ fetch: transport });
	/** 读者投稿与构建前台的请求不走后台的接口层，在这里照样子发。 */
	async function outside(name: RouteName, data?: object) {
		const response = await transport(buildPath(name), {
			method: routes[name].method,
			...(data && {
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify(data),
			}),
		});
		expect(response.ok, name).toBe(true);
		return response.json();
	}
	expect((await api.session()).authenticated).toBe(false);
	await expect(api.stats()).rejects.toMatchObject({ status: 401 });
	expect((await api.login({ password })).authenticated).toBe(true);
	expect((await api.session()).authenticated).toBe(true);
	return { api, outside, seen, backups, readerOrigin, hook, upstream };
}

it('友链在别处改过时保留输入，主动重新载入才替换表单与版本', async () => {
	const { api } = await adminFixture();
	const model = friends(api, overview(api));
	Object.assign(model.edit.form, { name: '友链', url: 'https://example.com/' });
	expect(await model.edit.save()).toBe(true);
	const old = model.list.items[0];
	if (!old) throw new Error('缺少友链');
	model.edit.edit(old);
	const { id, version, ...fields } = old;
	await api.friendUpdate(id, { ...fields, name: '新名字', expectedVersion: version });
	model.edit.form.description = '另一端改名后才写的简介';
	expect(await model.edit.save()).toBe(false);
	expect(model.edit.versionConflict).toMatchObject({ version: 2, replacesForm: true });
	expect(model.edit.form.description).toBe('另一端改名后才写的简介');
	expect(await model.edit.versionConflict?.reload()).toBe(true);
	expect(model.edit.versionConflict).toBeNull();
	expect(model.edit.form).toMatchObject({ name: '新名字', description: '' });
	expect(await model.edit.save()).toBe(true);
	expect(model.list.items[0]?.version).toBe(3);
});

it('分类改名时文章跟着改；去掉仍有文章在用的分类会被拦下，错误落在分类字段上', async () => {
	const { api } = await adminFixture();
	const { site } = siteSettings(api);
	await site.load();
	if (!site.form) throw new Error('缺少站点设置');
	const [first] = site.form.categories;
	if (!first) throw new Error('缺少分类');
	const post = await api.postCreate({ title: '占用', body: '', category: first.name });
	first.name = '改了名字';
	expect(await site.save()).toBe(true);
	expect((await api.postGet(post.id)).category).toBe('改了名字');
	site.form.categories.shift();
	expect(await site.save()).toBe(false);
	expect(site.conflict).toBe(false);
	expect(Object.keys(site.saving.fields)).toEqual(['categories']);
});

it('同样的冲突文案只在带版本时提供重新载入，重置后清除提示', async () => {
	const { edit } = friends(createClient(), overview(createClient()));
	const fail = (version?: number) =>
		edit.mutate(async () => {
			throw new ApiError(409, 'conflict', '写入失败', {}, version);
		});
	await fail(3);
	expect(edit.versionConflict).toMatchObject({ version: 3, replacesForm: false });
	expect(edit.action.error?.message).toBe('写入失败');
	await fail();
	expect(edit.versionConflict).toBeNull();
	await fail(4);
	expect(edit.versionConflict?.version).toBe(4);
	edit.reset();
	expect(edit.versionConflict).toBeNull();
});

it('内存 CMS：同源会话、全部管理操作、读者投稿、媒体和备份逐路由联调', async () => {
	const { api, outside, seen, backups, readerOrigin, hook, upstream } = await adminFixture();
	const media = mediaLibrary(api);
	const bytes = Buffer.from('R0lGODlhAQABAIAAAAAAAP///ywAAAAAAQABAAACAUwAOw==', 'base64');
	const picture = await api.mediaUpload(new File([bytes], '图.gif', { type: 'image/gif' }));
	await media.list.load();
	expect(media.list.items[0]).toEqual(picture);
	const editor = postEditor(api, null);
	Object.assign(editor.form, {
		title: '初稿',
		category: '技术',
		tags: ['日志'],
		body: '第一版',
		slug: 'first',
		cover: { mediaId: picture.id, alt: '图' },
	});
	expect(await editor.save()).toBe(true);
	const id = editor.post?.id ?? '';
	expect(await editor.publish()).toBe(true);
	expect(editor.post?.status).toBe('published');
	await media.remove(picture.id);
	expect(media.action.error?.message).toContain('初稿');
	expect(media.references?.[0]?.id).toBe(id);
	const other = await api.postUpdate(id, {
		expectedVersion: editor.post?.version ?? 0,
		body: '另一端',
	});
	editor.form.body = '第二版';
	editor.form.slug = 'second';
	expect(await editor.updatePublished()).toBe(false);
	expect(editor.status).toBe('conflict');
	expect(editor.saving.error?.version).toBe(other.version);
	expect(editor.remote).toEqual(other);
	expect(backups.size).toBe(1);
	expect(await editor.resolve(true)).toBe(true);
	expect(editor.post?.version).toBe(other.version + 1);
	expect(backups.size).toBe(0);
	expect(editor.post?.previousSlugs).toEqual(['first']);
	expect(await editor.releaseSlug('first')).toBe(true);
	expect(editor.post?.previousSlugs).toEqual([]);
	await editor.listRevisions();
	const first = editor.revisions.at(-1);
	expect(first).not.toHaveProperty('body');
	await editor.view(first?.id ?? '');
	expect(editor.revision?.body).toBe('第一版');
	await editor.restore(first?.id ?? '');
	expect(editor.restoredId).toBe(first?.id);
	expect(editor.revision?.id).toBe(first?.id);
	expect(editor.form.body).toBe('第一版');
	await editor.unpublish();
	editor.at = '2026-02-20T10:00';
	await editor.schedule();
	expect(editor.post?.status).toBe('scheduled');
	await editor.publish();
	const summary = overview(api);
	const review = comments(api, summary);
	await outside('commentSubmit', { postId: id, body: '你好', nickname: '读者' });
	await summary.load();
	expect(summary.stats?.pendingComments).toBe(1);
	review.owner = 'post';
	review.postId = id;
	await review.apply();
	const root = review.list.items[0]?.id ?? '';
	await review.moderate(root, 'approved');
	expect(summary.stats?.pendingComments).toBe(0);
	review.startReply(root);
	review.body = '欢迎';
	await review.reply();
	expect(review.list.items[0]).toMatchObject({
		isOwner: true,
		parentNickname: '读者',
		floor: 1,
		postTitle: editor.form.title,
	});
	expect(review.posts).toContainEqual({ value: id, label: editor.form.title });
	const snapshot = exportSnapshotSchema.parse(await outside('exportSnapshot'));
	expect(snapshot.posts[0]?.comments).toHaveLength(2);
	await review.remove(root);
	expect(review.result).toEqual({ kind: 'deleted', count: 2 });
	for (const body of ['留言一', '留言二'])
		await outside('commentSubmit', { postId: null, body, nickname: '访客' });
	review.owner = 'guestbook';
	await review.apply();
	await review.spamSource(review.list.items[0]?.id ?? '');
	expect(review.result?.count).toBe(2);
	review.selectAll(true);
	await review.approve();
	expect(review.result).toEqual({ kind: 'approved', count: 2 });
	review.selectAll(true);
	await review.reject();
	expect(review.result).toEqual({ kind: 'spam', count: 2 });
	review.result = null;
	expect(review.result).toBeNull();
	review.selectAll(true);
	await review.remove();
	expect(review.result).toEqual({ kind: 'deleted', count: 2 });
	const active = posts(api, false, summary);
	const trash = posts(api, true, summary);
	await active.remove(id);
	await trash.list.load();
	expect(trash.list.items[0]?.id).toBe(id);
	await trash.restore(id);
	expect((await api.postGet(id)).status).toBe('draft');
	await active.remove(id);
	await trash.purge(id);
	expect(trash.list.total).toBe(0);
	const links = friends(api, summary);
	Object.assign(links.edit.form, { name: '友链', url: readerOrigin });
	expect(await links.edit.save()).toBe(true);
	const friend = links.list.items[0];
	if (!friend) throw new Error('未查到新建的友链');
	links.edit.edit(friend);
	expect(await links.edit.save()).toBe(true);
	await links.edit.remove(friend.id);
	expect(links.list.items).toEqual([]);
	for (const name of ['甲', '乙'])
		await outside('friendApply', { name, url: `https://example.com/${name}`, description: '写作' });
	await Promise.all([links.applications.load(), summary.load()]);
	expect(summary.stats?.pendingFriendApplications).toBe(2);
	const [one, two] = links.applications.items;
	if (!one || !two) throw new Error('未查到申请');
	expect(await links.approve(one)).toBe(true);
	expect(await links.reject(two)).toBe(true);
	expect(links.list.items.map(({ name }) => name)).toEqual([one.name]);
	expect(links.applications.items).toEqual([]);
	expect(summary.stats?.pendingFriendApplications).toBe(0);
	const about = aboutPage(api);
	await about.load();
	if (!about.form) throw new Error('缺少关于页');
	about.form.body = '关于我';
	expect(await about.save()).toBe(true);
	expect(about.saved).toBe(true);
	await media.remove(picture.id);
	expect(media.list.total).toBe(0);
	const { site } = siteSettings(api);
	await site.load();
	if (!site.form) throw new Error('缺少站点设置');
	site.form.guestbookEnabled = false;
	site.form.commentsEnabled = false;
	await site.save();
	expect(await api.siteSettingsGet()).toMatchObject({
		guestbookEnabled: false,
		commentsEnabled: false,
	});
	const guide = writingGuide(api);
	await guide.load();
	if (!guide.form) throw new Error('缺少约定');
	guide.form.conventions = '先存草稿';
	await guide.save();
	expect((await api.writingGuideGet()).conventions).toBe('先存草稿');
	const access = tokens(api);
	access.form.name = '只读';
	access.form.scopes = ['content:read'];
	await access.create();
	expect(access.created?.token).toBeTruthy();
	access.dismiss();
	expect(access.created).toBeNull();
	expect(access.list.items[0]).not.toHaveProperty('token');
	await access.remove(access.list.items[0]?.id ?? '');
	expect(access.list.items).toHaveLength(0);
	expect(await api.visitReport({ range: 'today' })).toMatchObject({
		range: 'today',
		totals: { views: 0, visitors: 0 },
	});
	expect(await api.visitClear({ from: '2025-01-01', to: '2025-12-31' })).toEqual({ removed: 0 });
	await expect(api.visitClear({ from: '2025-12-31', to: '2025-01-01' })).rejects.toMatchObject({
		fields: { to: '结束日期不能早于开始日期' },
	});
	const settings = deploySettings(api);
	await settings.load();
	if (!settings.form) throw new Error('缺少部署设置');
	settings.form.hookUrl = `${hook}/test`;
	await settings.save();
	const deploy = deployments(api, summary);
	await deploy.trigger();
	expect(upstream).toHaveBeenCalledTimes(1);
	expect(deploy.list.items[0]).toMatchObject({ ok: true, httpStatus: 202 });
	expect(summary.stats?.posts.trashed).toBe(0);
	expect(summary.stats?.lastDeploy?.id).toBe(deploy.last?.id);
	expect(summary.stats?.pendingChanges).toBe(0);
	const download = vi.fn();
	await backup(api, download).download();
	expect(download).toHaveBeenCalledWith(expect.objectContaining({ type: 'application/zip' }));
	const log = activityLog(api);
	await log.load();
	expect(log.items[0]?.action).toBe('backup.download');
	log.filters.group = 'content';
	log.filters.q = '关于';
	await log.apply();
	expect(log.total).toBe(1);
	expect(log.items[0]?.action).toBe('about.update');
	expect((await api.logout()).authenticated).toBe(false);
	expect((await api.session()).authenticated).toBe(false);
	expect(Object.keys(api).filter((name) => !seen.has(name))).toEqual([]);
});
