import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { expect, it } from 'vitest';
import { documents, initialize } from '../db.ts';
import type { Dependencies } from '../deps.ts';

it('第二版迁移保留草稿、历史、关于页及站长设置，重开不会重建已删除的页面', () => {
	const db = new DatabaseSync(':memory:');
	try {
		const time = '2024-10-12T23:59:00.000Z';
		for (const migration of ['001-initial', '002-deploy'])
			db.exec(readFileSync(new URL(`../migrations/${migration}.sql`, import.meta.url), 'utf8'));
		db.exec('PRAGMA user_version=2');
		const insert = (table: string, id: string, item: unknown) =>
			db.prepare(`INSERT INTO ${table}(id,data) VALUES(?,?)`).run(id, JSON.stringify(item));
		insert('posts', 'p', {
			id: 'p',
			slug: 'old',
			title: '旧文',
			summary: '',
			channel: 'life',
			tags: [],
			series: null,
			cover: null,
			body: '两字',
			pinned: false,
			status: 'draft',
			publishedAt: null,
			createdAt: time,
			updatedAt: time,
		});
		insert('revisions', 'r', {
			id: 'r',
			postId: 'p',
			title: '旧文',
			body: '两字',
			author: '管理界面',
			createdAt: time,
		});
		insert('pages', 'about', { key: 'about', title: '旧关于', body: '旧简介', updatedAt: time });
		insert('settings', 'site', {
			title: '原站',
			subtitle: '',
			description: '简介',
			author: { name: '原作者', bio: '', avatar: null, links: [] },
		});
		const deps = { db, now: () => new Date(time), newId: () => 'id' } satisfies Pick<
			Dependencies,
			'db' | 'now' | 'newId'
		>;
		initialize(deps);
		const store = documents(db);
		expect(store.posts.get('p')).toMatchObject({
			canonicalUrl: null,
			scheduledAt: null,
			previousSlugs: [],
			contentUpdatedAt: time,
			deletedAt: null,
		});
		expect(store.revisions.get('r').postId).toBe('p');
		expect(db.prepare('SELECT words FROM posts').get()?.words).toBe(2);
		expect(store.settings.get('site')).toMatchObject({
			title: '原站',
			timezone: 'Asia/Shanghai',
			analytics: null,
			license: 'cc-by-nc-sa',
			footer: { icp: '', police: '', note: '', since: null },
			verification: { google: '', bing: '', baidu: '' },
		});
		const [page] = store.pages.list();
		expect(page).toMatchObject({
			slug: 'about',
			title: '旧关于',
			body: '旧简介',
			showInNav: true,
			createdAt: time,
		});
		store.pages.remove(page?.id ?? '');
		initialize(deps);
		expect(store.pages.list()).toEqual([]);
	} finally {
		db.close();
	}
});
