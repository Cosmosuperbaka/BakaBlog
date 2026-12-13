import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { expect, it } from 'vitest';
import { documents, initialize } from '../db.ts';

it('新库初始化默认内容，重开保留站长删除关于页的决定', () => {
	const db = new DatabaseSync(':memory:');
	try {
		const deps = { db, now: () => new Date('2026-01-01T00:00:00Z'), newId: () => 'about-id' };
		initialize(deps);
		const store = documents(db);
		expect(store.pages.list()).toEqual([
			{
				id: 'about-id',
				version: 1,
				slug: 'about',
				title: '关于',
				body: '',
				showInNav: true,
				sort: 0,
				createdAt: deps.now().toISOString(),
				updatedAt: deps.now().toISOString(),
			},
		]);
		expect(store.settings.get('site').title).toBe('忘却之庭');
		expect(store.guide.get('guide')).toEqual({ conventions: '' });
		expect(store.deploySettings.get('deploy')).toEqual({ hookUrl: null, autoDeploy: false });
		store.pages.remove('about-id');
		initialize(deps);
		expect(store.pages.list()).toEqual([]);
	} finally {
		db.close();
	}
});

it('版本一升级保留文章与站点数据，补齐开关，重复启动保留关闭决定', () => {
	const db = new DatabaseSync(':memory:');
	try {
		db.exec(readFileSync(new URL('../migrations/001-initial.sql', import.meta.url), 'utf8'));
		db.exec('PRAGMA user_version=1');
		db.prepare('INSERT INTO posts(id,data) VALUES(?,?)').run(
			'old',
			JSON.stringify({ title: '旧文章', slug: 'old' }),
		);
		db.prepare('INSERT INTO settings(id,data) VALUES(?,?)').run(
			'site',
			JSON.stringify({ title: '旧站点' }),
		);
		const deps = { db, now: () => new Date(0), newId: () => 'unused' };
		initialize(deps);
		expect(db.prepare('PRAGMA user_version').get()?.user_version).toBe(4);
		const site = () =>
			JSON.parse(String(db.prepare("SELECT data FROM settings WHERE id='site'").get()?.data));
		expect(site()).toEqual({ title: '旧站点', commentsEnabled: true, guestbookEnabled: true });
		expect(JSON.parse(String(db.prepare('SELECT data FROM posts').get()?.data))).toEqual({
			title: '旧文章',
			slug: 'old',
			version: 1,
			commentsEnabled: true,
		});
		db.exec("UPDATE settings SET data=json_set(data,'$.commentsEnabled',json('false'))");
		initialize(deps);
		expect(site().commentsEnabled).toBe(false);
	} finally {
		db.close();
	}
});

it('从版本二升级时已有文章和回收站都从 1 起算，重启不重置', () => {
	const db = new DatabaseSync(':memory:');
	try {
		for (const name of ['001-initial', '002-comments'])
			db.exec(readFileSync(new URL(`../migrations/${name}.sql`, import.meta.url), 'utf8'));
		db.exec('PRAGMA user_version=2');
		for (const slug of ['active', 'trash'])
			db.prepare('INSERT INTO posts(id,data) VALUES(?,?)').run(
				slug,
				JSON.stringify({
					slug,
					commentsEnabled: false,
					deletedAt: slug === 'trash' ? '2026-01-01T00:00:00Z' : null,
				}),
			);
		const deps = { db, now: () => new Date(0), newId: () => 'unused' };
		initialize(deps);
		const versions = () =>
			db
				.prepare(
					"SELECT data->>'version' AS version,data->>'commentsEnabled' AS enabled FROM posts",
				)
				.all();
		expect(versions()).toEqual([
			{ version: 1, enabled: 0 },
			{ version: 1, enabled: 0 },
		]);
		db.exec("UPDATE posts SET data=json_set(data,'$.version',7)");
		initialize(deps);
		expect(versions().map((row) => row.version)).toEqual([7, 7]);
	} finally {
		db.close();
	}
});

it('版本三老库补齐五类内容序号，保留原记录与文章序号，重启不重置', () => {
	const db = new DatabaseSync(':memory:');
	try {
		const deps = { db, now: () => new Date(0), newId: () => 'about' };
		initialize(deps);
		const tables = ['projects', 'albums', 'pages', 'friends', 'notes'];
		for (const table of tables)
			db.prepare(`INSERT INTO ${table}(id,data) VALUES(?,?)`).run(
				'old',
				JSON.stringify({ id: 'old', slug: 'old', title: '原记录' }),
			);
		db.exec(
			`INSERT INTO posts(id,data) VALUES('p','{"slug":"p","version":9}'); PRAGMA user_version=3`,
		);
		initialize(deps);
		for (const table of tables) {
			const row = db.prepare(`SELECT data FROM ${table} WHERE id='old'`).get();
			expect(JSON.parse(String(row?.data))).toEqual({
				id: 'old',
				slug: 'old',
				title: '原记录',
				version: 1,
			});
		}
		db.exec("UPDATE projects SET data=json_set(data,'$.version',7)");
		initialize(deps);
		expect(db.prepare("SELECT data->>'version' AS v FROM projects").get()?.v).toBe(7);
		expect(db.prepare("SELECT data->>'version' AS v FROM posts").get()?.v).toBe(9);
	} finally {
		db.close();
	}
});

it('数据库版本高于当前服务时拒绝启动', () => {
	const db = new DatabaseSync(':memory:');
	try {
		db.exec('PRAGMA user_version=5');
		expect(() => initialize({ db, now: () => new Date(), newId: () => 'id' })).toThrow(
			'数据库版本高于当前服务',
		);
		expect(db.prepare('PRAGMA user_version').get()?.user_version).toBe(5);
		expect(db.prepare('SELECT name FROM sqlite_master').all()).toEqual([]);
	} finally {
		db.close();
	}
});
