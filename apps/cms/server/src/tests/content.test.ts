import * as contract from '@bakablog/contract';
import { expect, it, vi } from 'vitest';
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
		category: '技术',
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
	expect((await search('?q=debug&category=技术')).items.map((p) => p.id)).toEqual([tech.id]);
	expect((await search('?q=release')).total).toBe(1);
	expect((await search('?q=release&category=生活')).total).toBe(0);
	const page = await search('?tag=日志&status=draft&limit=1&offset=1');
	expect(page.total).toBe(2);
	expect(page.items.map((p) => p.id)).toEqual([first.id]);
	expect(page.items[0]).not.toHaveProperty('body');
	expect(await success(contract.tagListResponseSchema, f.request('tagList'))).toEqual({
		items: [{ tag: '日志', count: 2 }],
	});
});
it('搜文章认地址、用过的旧地址和整条网址，认不出是哪篇的照样在正文里找', async () => {
	const f = await fixture();
	await f.login();
	const create = async (data: object) =>
		(
			await success(
				contract.postSchema,
				f.request('postCreate', { data: { ...draft, ...data } }),
				201,
			)
		).id;
	const pier = await create({ slug: 'harbor-2026', title: '海边' });
	const params = { id: pier };
	await success(
		contract.postSchema,
		f.request('postPublish', { params, data: { expectedVersion: 1 } }),
	);
	await success(
		contract.postSchema,
		f.request('postUpdate', { params, data: { expectedVersion: 2, slug: 'pier' } }),
	);
	const mention = await create({
		slug: 'notes',
		title: '旁记',
		body: '见 [海边](/posts/pier/)，另见 https://other.example.com/posts/tide-table/',
	});
	const search = async (q: string, more = {}) =>
		(
			await success(
				contract.postListResponseSchema,
				f.request('postList', { query: `?${new URLSearchParams({ q, ...more })}` }),
			)
		).items.map(({ id }) => id);
	expect(await search('harbor')).toEqual([pier]);
	expect(await search('PIER')).toEqual([mention, pier]);
	const long = `https://blog.example.com/posts/harbor-2026/?from=${'x'.repeat(120)}#%E6%B5%B7`;
	for (const q of ['/posts/pier/', 'posts/PIER', 'https://blog.example.com/posts/pier/', long])
		expect(await search(q), q).toEqual([pier]);
	expect(await search('/posts/pier/', { status: 'draft' })).toEqual([]);
	expect(await search('https://other.example.com/posts/tide-table/')).toEqual([mention]);
	expect(await search('/posts/nowhere/')).toEqual([]);
	// 在回收站里的不算，提到它的那篇仍找得到。
	expect((await f.request('postDelete', { params })).status).toBe(204);
	expect(await search('/posts/pier/')).toEqual([mention]);
});
it('没填地址时从标题里取英文，取不到就编号，避开旧地址和回收站里的文章', async () => {
	const f = await fixture();
	await f.login();
	const make = (title: string) =>
		success(contract.postSchema, f.request('postCreate', { data: { ...draft, title } }), 201);
	const first = await make('海边');
	const params = { id: first.id };
	expect([first.slug, (await make('雨天')).slug]).toEqual(['post', 'post-2']);
	expect((await make(' Hello, 世界 World! ')).slug).toBe('hello-world');
	await success(
		contract.postSchema,
		f.request('postPublish', { params, data: { expectedVersion: 1 } }),
	);
	await success(
		contract.postSchema,
		f.request('postUpdate', { params, data: { expectedVersion: 2, slug: 'post-3' } }),
	);
	expect((await f.request('postDelete', { params })).status).toBe(204);
	expect((await make('又一篇')).slug).toBe('post-4');
	const gone = await failure(f.request('postGet', { params }), 404, 'not_found');
	expect(gone.message).toContain('在回收站里');
	await failure(f.request('postGet', { params: { id: 'none' } }), 404, 'not_found');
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
	expect((await stats()).pendingChanges).toBe(0);
	f.tick();
	const first = await success(
		contract.postSchema,
		f.request('postPublish', { data: { expectedVersion: post.version }, params }),
	);
	expect(first.publishedAt).toBe(f.deps.now().toISOString());
	expect((await stats()).pendingChanges).toBe(1);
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
	expect(await stats()).toMatchObject({
		posts: { draft: 0, published: 0 },
		pendingChanges: 2,
		lastDeploy: null,
	});
});
it('首次读取关于页和站点设置有初值，重新装配保留修改与友链顺序', async () => {
	const f = await fixture();
	await f.login();
	const about = await success(contract.aboutSchema, f.request('aboutGet'));
	expect(about).toMatchObject({ body: '', version: 1 });
	const site = await success(contract.siteSettingsSchema, f.request('siteSettingsGet'));
	expect(site.title).toBe('BakaBlog');
	const save = (expectedVersion: number, body: string) =>
		f.request('aboutUpdate', { data: { expectedVersion, body } });
	f.tick();
	const edited = await success(contract.aboutSchema, save(1, '简介'));
	expect(edited).toEqual({ version: 2, body: '简介', updatedAt: f.deps.now().toISOString() });
	expect((await failure(save(1, '覆盖'), 409, 'conflict')).version).toBe(2);
	f.tick();
	expect(await success(contract.aboutSchema, save(2, '简介'))).toEqual({ ...edited, version: 3 });
	expect((await success(contract.statsResponseSchema, f.request('stats'))).pendingChanges).toBe(1);
	await success(
		contract.siteSettingsSchema,
		f.request('siteSettingsUpdate', { data: { ...site, subtitle: '一座花园' } }),
	);
	await f.restart();
	expect((await success(contract.siteSettingsSchema, f.request('siteSettingsGet'))).subtitle).toBe(
		'一座花园',
	);
	expect(await success(contract.aboutSchema, f.request('aboutGet'))).toEqual({
		...edited,
		version: 3,
	});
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
	const list = await success(contract.friendListResponseSchema, f.request('friendList'));
	expect(list.items.map((friend) => friend.id)).toEqual([two.id, one.id]);
	expect((await f.request('friendDelete', { params: { id: one.id } })).status).toBe(204);
	expect(
		(await success(contract.exportSnapshotSchema, f.request('exportSnapshot'))).friends.map(
			(friend) => friend.id,
		),
	).toEqual([two.id]);
});

it('文章列表与统计走索引，不逐篇读整张表', async () => {
	const f = await fixture();
	await f.login();
	const prepare = vi.spyOn(f.db, 'prepare');
	await success(contract.postListResponseSchema, f.request('postList'));
	await success(contract.statsResponseSchema, f.request('stats'));
	const queries = prepare.mock.calls
		.map(([sql]) => sql)
		.filter((sql) => sql.includes('FROM posts'));
	prepare.mockRestore();
	expect(queries.length).toBeGreaterThan(3);
	for (const sql of queries) {
		const plan = f.db
			.prepare(`EXPLAIN QUERY PLAN ${sql}`)
			.all(...Array.from(sql.matchAll(/\?/g), () => 1))
			.map((step) => String(step.detail));
		expect(plan.join('；'), sql).not.toMatch(/SCAN posts(?! USING)|TEMP B-TREE/);
		// 按状态数篇数、加字数时，索引里就有答案，不必读正文。
		if (sql.includes('status=')) expect(plan.join('；'), sql).toContain('posts_words');
	}
});
