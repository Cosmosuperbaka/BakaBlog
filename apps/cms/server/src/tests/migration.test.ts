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

it('数据库版本高于当前服务时拒绝启动', () => {
	const db = new DatabaseSync(':memory:');
	try {
		db.exec('PRAGMA user_version=2');
		expect(() => initialize({ db, now: () => new Date(), newId: () => 'id' })).toThrow(
			'数据库版本高于当前服务',
		);
		expect(db.prepare('PRAGMA user_version').get()?.user_version).toBe(2);
		expect(db.prepare('SELECT name FROM sqlite_master').all()).toEqual([]);
	} finally {
		db.close();
	}
});
