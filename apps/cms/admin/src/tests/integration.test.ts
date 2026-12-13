import { randomBytes, randomUUID } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { buildPath, routes } from '@bakablog/contract';
import { expect, it, vi } from 'vitest';
import { createApp } from '../../../server/src/app.ts';
import { hashPassword } from '../../../server/src/password.ts';
import { createClient } from '../lib/api.ts';
import { albums, friends, notes, pages, projects, tags } from '../lib/catalog.svelte.ts';
import { comments, pendingCount } from '../lib/comments.svelte.ts';
import { mediaLibrary } from '../lib/media.svelte.ts';
import { activityLog, backup, dashboard, deployments } from '../lib/operations.svelte.ts';
import { postEditor } from '../lib/post-editor.svelte.ts';
import { posts } from '../lib/posts.svelte.ts';
import { deploySettings, siteSettings, tokens, writingGuide } from '../lib/settings.svelte.ts';
import { localBackups } from './storage.ts';

it('内存 CMS：同源会话、全部管理操作、读者投稿、媒体和备份逐路由联调', async ({
	onTestFinished,
}) => {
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
			origin,
			readerOrigin,
			production: true,
			staticDir: join(import.meta.dirname, '../..'),
			commentHashKey: randomBytes(32).toString('hex'),
			passwordHash: await hashPassword(password),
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
	const api = createClient({
		fetch: async (path, init) => {
			const headers = new Headers(init.headers);
			const reader = path === buildPath('commentSubmit');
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
		},
	});
	expect((await api.session()).authenticated).toBe(false);
	await expect(api.stats()).rejects.toMatchObject({ status: 401 });
	expect((await api.login({ password })).authenticated).toBe(true);
	expect((await api.session()).authenticated).toBe(true);
	const media = mediaLibrary(api);
	const bytes = Buffer.from('R0lGODlhAQABAIAAAAAAAP///ywAAAAAAQABAAACAUwAOw==', 'base64');
	const picture = await api.mediaUpload(new File([bytes], '图.gif'));
	expect((await api.mediaFile(picture.id, picture.filename)).size).toBe(bytes.length);
	await media.list.load();
	expect(media.list.items[0]).toEqual(picture);
	const editor = postEditor(api, null, vi.fn());
	Object.assign(editor.form, {
		title: '初稿',
		channel: 'tech',
		tags: ['日志'],
		body: '第一版',
		slug: 'first',
		cover: { mediaId: picture.id, alt: '图' },
	});
	expect(await editor.save()).toBe(true);
	const id = editor.post?.id ?? '';
	await editor.inspect();
	expect(editor.check?.stats.words).toBeGreaterThan(0);
	expect(await editor.publish()).toBe(true);
	expect(editor.post?.status).toBe('published');
	await media.remove(picture.id);
	expect(media.action.error?.message).toContain('初稿');
	expect(media.references[0]?.id).toBe(id);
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
	await api.commentPreflight();
	const badge = pendingCount(api);
	const review = comments(api, badge);
	await api.commentSubmit({ postId: id, body: '你好', nickname: '读者' });
	await badge.load();
	expect(badge.count).toBe(1);
	review.owner = 'post';
	review.postId = id;
	await review.apply();
	const root = review.list.items[0]?.id ?? '';
	await review.moderate(root, 'approved');
	expect(badge.count).toBe(0);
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
	expect((await api.exportSnapshot()).posts[0]?.comments).toHaveLength(2);
	await review.remove(root);
	expect(review.result).toEqual({ kind: 'deleted', count: 2 });
	for (const body of ['留言一', '留言二'])
		await api.commentSubmit({ postId: null, body, nickname: '访客' });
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
	const labels = tags(api);
	Object.assign(labels.form, { from: '日志', to: '日记' });
	await labels.rename();
	expect(labels.updated).toBe(1);
	expect(labels.list.items[0]).toEqual({ tag: '日记', count: 1 });
	await labels.remove('日记');
	expect(labels.updated).toBe(1);
	expect(labels.list.items).toEqual([]);
	const active = posts(api);
	const trash = posts(api, true);
	await active.remove(id);
	await trash.list.load();
	expect(trash.list.items[0]?.id).toBe(id);
	await trash.restore(id);
	expect((await api.postGet(id)).status).toBe('draft');
	await active.remove(id);
	await trash.purge(id);
	expect(trash.list.total).toBe(0);
	const note = notes(api);
	note.edit.form.body = '短记';
	const album = albums(api);
	album.edit.form.title = '相册';
	album.addPhoto();
	Object.assign(album.edit.form.photos[0] ?? {}, { mediaId: picture.id });
	const project = projects(api);
	project.edit.form.name = '作品';
	const friend = friends(api);
	Object.assign(friend.edit.form, { name: '友链', url: readerOrigin });
	const page = pages(api);
	Object.assign(page.edit.form, { title: '清单', slug: 'list', sort: -1 });
	async function exercise<Item extends { id: string; status?: string }>(catalog: {
		list: { items: Item[] };
		edit: {
			id: string | null;
			save(): Promise<boolean>;
			edit(item: Item): Promise<boolean>;
			remove(id: string): Promise<boolean>;
		};
		publish?: (id: string, visible: boolean) => Promise<boolean>;
	}) {
		expect(await catalog.edit.save()).toBe(true);
		const item = catalog.list.items[0];
		if (!item) throw new Error('未查到新建内容');
		if ('publish' in catalog) {
			await catalog.publish(item.id, true);
			expect(catalog.list.items[0]?.status).toBe('published');
			await catalog.publish(item.id, false);
		}
		await catalog.edit.edit(item);
		expect(catalog.edit.id).toBe(item.id);
		expect(await catalog.edit.save()).toBe(true);
		await catalog.edit.remove(item.id);
		expect(catalog.list.items.some((entry) => entry.id === item.id)).toBe(false);
	}
	await exercise(note);
	await exercise(album);
	await exercise(project);
	await exercise(friend);
	await exercise(page);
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
	expect(access.secret).toBeTruthy();
	access.dismiss();
	expect(access.secret).toBeNull();
	expect(access.list.items[0]).not.toHaveProperty('token');
	await access.remove(access.list.items[0]?.id ?? '');
	expect(access.list.items).toHaveLength(0);
	const settings = deploySettings(api);
	await settings.load();
	if (!settings.form) throw new Error('缺少部署设置');
	settings.form.hookUrl = `${hook}/test`;
	await settings.save();
	const deploy = deployments(api);
	await deploy.trigger();
	expect(upstream).toHaveBeenCalledTimes(1);
	expect(deploy.list.items[0]).toMatchObject({ ok: true, httpStatus: 202 });
	const overview = dashboard(api);
	await overview.load();
	expect(overview.badge.count).toBe(0);
	expect(overview.stats?.posts.trashed).toBe(0);
	expect(overview.deploys[0]?.id).toBe(deploy.last?.id);
	const download = vi.fn();
	await backup(api, download).download();
	expect(download).toHaveBeenCalledWith(expect.objectContaining({ type: 'application/zip' }));
	const log = activityLog(api);
	await log.load();
	expect(log.items[0]?.action).toBe('backup.download');
	log.filters.group = 'content';
	log.filters.q = '删除了标签';
	await log.apply();
	expect(log.total).toBe(1);
	expect(log.items[0]?.action).toBe('tag.delete');
	expect((await api.logout()).authenticated).toBe(false);
	expect((await api.session()).authenticated).toBe(false);
	expect(seen).toEqual(new Set(Object.keys(routes)));
});
