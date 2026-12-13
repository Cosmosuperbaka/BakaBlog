import { readFileSync } from 'node:fs';
import type { DatabaseSync, SQLInputValue } from 'node:sqlite';
import {
	activitySchema,
	adminCommentSchema,
	albumSchema,
	deployRecordSchema,
	deploySettingsSchema,
	friendSchema,
	mediaSchema,
	noteSchema,
	pageSchema,
	postRevisionSchema,
	postSchema,
	projectSchema,
	siteSettingsSchema,
	writingGuideInputSchema,
} from '@bakablog/contract';
import type { z } from 'zod';
import type { Dependencies } from './deps.ts';
import { missing } from './errors.ts';

export function transaction<T>(db: DatabaseSync, action: () => T, write = true): T {
	db.exec(write ? 'BEGIN IMMEDIATE' : 'BEGIN');
	try {
		const result = action();
		db.exec('COMMIT');
		return result;
	} catch (error) {
		db.exec('ROLLBACK');
		throw error;
	}
}

export function initialize({ db, now, newId }: Pick<Dependencies, 'db' | 'now' | 'newId'>) {
	db.exec('PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000; PRAGMA journal_mode=WAL;');
	transaction(db, () => {
		const version = Number(db.prepare('PRAGMA user_version').get()?.user_version);
		if (version > 4) throw new Error('数据库版本高于当前服务');
		if (version === 0) {
			db.exec(readFileSync(new URL('./migrations/001-initial.sql', import.meta.url), 'utf8'));
			db.exec('PRAGMA user_version=1');
			const store = documents(db);
			const time = now().toISOString();
			const id = newId();
			store.pages.insert(id, {
				id,
				version: 1,
				slug: 'about',
				title: '关于',
				body: '',
				showInNav: true,
				sort: 0,
				createdAt: time,
				updatedAt: time,
			});
			store.settings.insert('site', {
				commentsEnabled: true,
				guestbookEnabled: true,
				title: '忘却之庭',
				subtitle: '',
				description: '',
				author: { name: '博主', bio: '', avatar: null, links: [] },
				timezone: 'Asia/Shanghai',
				footer: { icp: '', police: '', since: null, note: '' },
				license: 'cc-by-nc-sa',
				analytics: null,
				verification: { google: '', bing: '', baidu: '' },
			});
		}
		if (version < 2) {
			db.exec(readFileSync(new URL('./migrations/002-comments.sql', import.meta.url), 'utf8'));
			db.exec('PRAGMA user_version=2');
		}
		if (version < 3) {
			db.exec(readFileSync(new URL('./migrations/003-post-version.sql', import.meta.url), 'utf8'));
			db.exec('PRAGMA user_version=3');
		}
		if (version < 4) {
			db.exec(
				readFileSync(new URL('./migrations/004-content-version.sql', import.meta.url), 'utf8'),
			);
			db.exec('PRAGMA user_version=4');
		}
	});
}

// 表名和查询片段只来自本模块和业务代码，所有请求值都以参数绑定。
function collection<S extends z.ZodType>(db: DatabaseSync, table: string, schema: S) {
	type Item = z.output<S>;
	const decode = (data: unknown): Item => schema.parse(JSON.parse(String(data)));
	function* iterate(clause = '', ...params: SQLInputValue[]): Generator<Item> {
		for (const row of db.prepare(`SELECT data FROM ${table} ${clause}`).iterate(...params))
			yield decode(row.data);
	}
	return {
		iterate,
		get(id: string): Item {
			const row = db.prepare(`SELECT data FROM ${table} WHERE id=?`).get(id);
			return row ? decode(row.data) : missing();
		},
		list(clause = '', ...params: SQLInputValue[]): Item[] {
			return [...iterate(clause, ...params)];
		},
		count(clause = '', ...params: SQLInputValue[]) {
			return Number(db.prepare(`SELECT count(*) AS n FROM ${table} ${clause}`).get(...params)?.n);
		},
		insert(id: string, item: Item) {
			db.prepare(`INSERT INTO ${table}(id,data) VALUES(?,?)`).run(
				id,
				JSON.stringify(schema.parse(item)),
			);
			return item;
		},
		update(id: string, item: Item) {
			if (
				!db
					.prepare(`UPDATE ${table} SET data=? WHERE id=?`)
					.run(JSON.stringify(schema.parse(item)), id).changes
			)
				missing();
			return item;
		},
		remove(id: string) {
			if (!db.prepare(`DELETE FROM ${table} WHERE id=?`).run(id).changes) missing();
		},
	};
}

export function documents(db: DatabaseSync) {
	return {
		comments: collection(db, 'comments', adminCommentSchema),
		activity: collection(db, 'activity', activitySchema),
		albums: collection(db, 'albums', albumSchema),
		projects: collection(db, 'projects', projectSchema),
		guide: collection(db, 'writing_guide', writingGuideInputSchema),
		deploySettings: collection(db, 'deploy_settings', deploySettingsSchema),
		deployRecords: collection(db, 'deploy_records', deployRecordSchema),
		posts: collection(db, 'posts', postSchema),
		notes: collection(db, 'notes', noteSchema),
		revisions: collection(db, 'revisions', postRevisionSchema),
		friends: collection(db, 'friends', friendSchema),
		pages: collection(db, 'pages', pageSchema),
		settings: collection(db, 'settings', siteSettingsSchema),
		media: collection(db, 'media', mediaSchema),
	};
}
export type Documents = ReturnType<typeof documents>;
