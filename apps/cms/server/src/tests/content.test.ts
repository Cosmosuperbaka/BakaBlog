import * as contract from '@bakablog/contract';
import { expect, it } from 'vitest';
import { z } from 'zod';
import { draft, failure, fixture, success } from './fixture.ts';

it('文章 slug 全局唯一，分页筛选与子串搜索保留过滤后总数', async () => {
	const f = await fixture();
	await f.login();
	const create = (data: unknown) =>
		success(contract.postSchema, f.request('postCreate', { data }), 201);
	const first = await create({ ...draft, summary: '100% 完成', tags: ['日志', '日志'] });
	const next = await create({ ...draft, body: '另一个段落', tags: ['日志'] });
	const tech = await create({
		...draft,
		title: 'Release Notes',
		channel: 'tech',
		body: 'DEBUG 内容',
	});
	expect(first.slug).not.toBe(next.slug);
	expect(tech.slug).toBe('release-notes');
	await failure(f.request('postCreate', { data: { ...draft, slug: first.slug } }), 409, 'conflict');
	await failure(
		f.request('postUpdate', {
			params: { id: next.id },
			data: { expectedVersion: next.version, slug: first.slug },
		}),
		409,
		'conflict',
	);
	const search = (query: string) =>
		success(contract.postListResponseSchema, f.request('postList', { query }));
	expect((await search('?q=%25')).items.map((p) => p.id)).toEqual([first.id]);
	expect((await search('?q=debug&channel=tech')).items.map((p) => p.id)).toEqual([tech.id]);
	expect((await search('?q=release')).total).toBe(1);
	expect((await search('?q=release&channel=life')).total).toBe(0);
	const page = await search('?tag=日志&status=draft&limit=1&offset=1');
	expect(page.total).toBe(2);
	expect(page.items.map((p) => p.id)).toEqual([first.id]);
	expect(page.items[0]).not.toHaveProperty('body');
	expect(await success(contract.tagListResponseSchema, f.request('tagList'))).toEqual({
		items: [{ tag: '日志', count: 2 }],
	});
});
it('同一操作者恢复旧版会保留恢复前的全文，相同内容仅递增序号且不可跨文章恢复', async () => {
	const f = await fixture();
	await f.login();
	const post = await success(contract.postSchema, f.request('postCreate', { data: draft }), 201);
	const params = { id: post.id };
	const revisions = () =>
		success(contract.postRevisionListResponseSchema, f.request('postRevisionList', { params }));
	const initial = (await revisions()).items[0];
	expect(initial?.author).toBe('管理界面');
	const auth = `Bearer ${(await f.token(['content:write', 'content:publish'])).token}`;
	await success(
		contract.postSchema,
		f.request('postUpdate', {
			params,
			auth,
			data: { expectedVersion: post.version, summary: '摘要' },
		}),
	);
	expect((await revisions()).items).toHaveLength(1);
	await success(
		contract.postSchema,
		f.request('postPublish', { data: { expectedVersion: 2 }, params }),
	);
	await success(
		contract.postSchema,
		f.request('postUpdate', {
			params,
			auth,
			data: { expectedVersion: 3, title: '修改标题', body: '新正文' },
		}),
	);
	const edited = (await revisions()).items[0];
	expect(edited?.author).toBe('发文助手');
	const restore = { id: post.id, revisionId: initial?.id ?? '' };
	f.tick();
	const restored = await success(
		contract.postSchema,
		f.request('postRevisionRestore', { data: { expectedVersion: 4 }, params: restore, auth }),
	);
	expect(restored).toMatchObject({ ...draft, summary: '摘要' });
	expect(
		await success(
			contract.postRevisionSchema,
			f.request('postRevisionGet', {
				params: { ...params, revisionId: edited?.id ?? '' },
			}),
		),
	).toMatchObject({ title: '修改标题', body: '新正文' });
	expect((await revisions()).items).toHaveLength(3);
	f.tick();
	expect(
		await success(
			contract.postSchema,
			f.request('postRevisionRestore', {
				data: { expectedVersion: restored.version },
				params: restore,
			}),
		),
	).toEqual({ ...restored, version: restored.version + 1 });
	expect((await revisions()).items).toHaveLength(3);
	const other = await success(contract.postSchema, f.request('postCreate', { data: draft }), 201);
	for (const name of ['postRevisionRestore', 'postRevisionGet'] as const)
		await failure(
			f.request(name, {
				params: { ...restore, id: other.id },
				...(name === 'postRevisionRestore' && { data: { expectedVersion: other.version } }),
			}),
			404,
			'not_found',
		);
	expect((await f.request('postDelete', { params })).status).toBe(204);
	await failure(f.request('postRevisionList', { params }), 404, 'not_found');
	expect((await f.request('trashPostPurge', { params })).status).toBe(204);
	expect(f.db.prepare('SELECT count(*) AS n FROM revisions WHERE post_id=?').get(post.id)?.n).toBe(
		0,
	);
	await failure(f.request('postGet', { params }), 404, 'not_found');
});
it('首次发布时间保留，公开变更标记在最后一条内容撤回和删除后仍存在', async () => {
	const f = await fixture();
	await f.login();
	const stats = () => success(contract.statsResponseSchema, f.request('stats'));
	const snapshot = () => success(contract.exportSnapshotSchema, f.request('exportSnapshot'));
	const post = await success(contract.postSchema, f.request('postCreate', { data: draft }), 201);
	const params = { id: post.id };
	expect((await stats()).pendingDeploy).toBe(false);
	f.tick();
	const first = await success(
		contract.postSchema,
		f.request('postPublish', { data: { expectedVersion: post.version }, params }),
	);
	expect(first.publishedAt).toBe(f.deps.now().toISOString());
	expect((await stats()).pendingDeploy).toBe(true);
	f.tick();
	expect(
		(await success(contract.postSchema, f.request('postUnpublish', { params }))).publishedAt,
	).toBe(first.publishedAt);
	expect((await snapshot()).posts).toEqual([]);
	f.tick();
	expect(
		(
			await success(
				contract.postSchema,
				f.request('postPublish', { data: { expectedVersion: 3 }, params }),
			)
		).publishedAt,
	).toBe(first.publishedAt);
	const later = await success(contract.postSchema, f.request('postCreate', { data: draft }), 201);
	await success(
		contract.postSchema,
		f.request('postPublish', {
			data: { expectedVersion: later.version },
			params: { id: later.id },
		}),
	);
	expect((await snapshot()).posts.map((p) => p.id)).toEqual([later.id, post.id]);
	for (const id of [post.id, later.id])
		expect((await f.request('postDelete', { params: { id } })).status).toBe(204);
	const note = await success(
		contract.noteSchema,
		f.request('noteCreate', { data: { body: '短记' } }),
		201,
	);
	const n = { id: note.id };
	await success(
		contract.noteSchema,
		f.request('noteUpdate', { params: n, data: { body: '改后', expectedVersion: note.version } }),
	);
	const withdrawn = await success(contract.noteSchema, f.request('noteUnpublish', { params: n }));
	expect(
		(
			await success(
				contract.noteListResponseSchema,
				f.request('noteList', { query: '?status=published' }),
			)
		).total,
	).toBe(0);
	expect(
		(
			await success(
				contract.noteSchema,
				f.request('notePublish', { params: n, data: { expectedVersion: withdrawn.version } }),
			)
		).publishedAt,
	).toBe(note.publishedAt);
	expect((await f.request('noteDelete', { params: n })).status).toBe(204);
	expect(await stats()).toMatchObject({
		posts: { draft: 0, published: 0 },
		notes: { draft: 0, published: 0 },
		pendingDeploy: true,
		lastDeploy: null,
	});
});
it('首次读取页面和站点设置有初值，重新装配保留修改与友链顺序', async () => {
	const f = await fixture();
	await f.login();
	const about = (await success(contract.pageListResponseSchema, f.request('pageList'))).items[0];
	if (!about) throw new Error('缺少关于页面');
	const params = { id: about.id };
	const page = await success(contract.pageSchema, f.request('pageGet', { params }));
	expect(page.title).toBe('关于');
	const site = await success(contract.siteSettingsSchema, f.request('siteSettingsGet'));
	expect(site.title).toBe('忘却之庭');
	await success(
		contract.pageSchema,
		f.request('pageUpdate', {
			params,
			data: {
				expectedVersion: page.version,
				title: '关于我',
				body: '简介',
				slug: 'about',
				showInNav: true,
				sort: 0,
			},
		}),
	);
	expect((await success(contract.statsResponseSchema, f.request('stats'))).pendingDeploy).toBe(
		true,
	);
	await success(
		contract.siteSettingsSchema,
		f.request('siteSettingsUpdate', { data: { ...site, subtitle: '一座花园' } }),
	);
	await f.restart();
	expect((await success(contract.siteSettingsSchema, f.request('siteSettingsGet'))).subtitle).toBe(
		'一座花园',
	);
	expect((await success(contract.pageSchema, f.request('pageGet', { params }))).body).toBe('简介');
	const data = {
		name: '友人',
		url: 'https://example.com',
		avatarUrl: null,
		description: '',
		sort: 1,
	};
	const one = await success(contract.friendSchema, f.request('friendCreate', { data }), 201);
	const two = await success(
		contract.friendSchema,
		f.request('friendCreate', { data: { ...data, sort: 3 } }),
		201,
	);
	await success(
		contract.friendSchema,
		f.request('friendUpdate', {
			params: { id: two.id },
			data: { ...data, expectedVersion: two.version, sort: 0 },
		}),
	);
	const list = await success(
		z.strictObject({ items: z.array(contract.friendSchema) }),
		f.request('friendList'),
	);
	expect(list.items.map((friend) => friend.id)).toEqual([two.id, one.id]);
	expect((await f.request('friendDelete', { params: { id: one.id } })).status).toBe(204);
	expect(
		(await success(contract.exportSnapshotSchema, f.request('exportSnapshot'))).friends.map(
			(friend) => friend.id,
		),
	).toEqual([two.id]);
});
