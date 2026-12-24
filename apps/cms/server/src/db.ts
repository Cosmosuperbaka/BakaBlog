import { randomUUID } from 'node:crypto';
import {
	closeSync,
	fsyncSync,
	lstatSync,
	openSync,
	readFileSync,
	renameSync,
	rmSync,
} from 'node:fs';
import { DatabaseSync, type SQLInputValue } from 'node:sqlite';
import {
	aboutSchema,
	activitySchema,
	adminCommentSchema,
	deployRecordSchema,
	deploySettingsSchema,
	friendApplicationSchema,
	friendSchema,
	mediaSchema,
	postRevisionSchema,
	postSchema,
	siteSettingsSchema,
	writingGuideSchema,
} from '@bakablog/contract';
import { readBody } from '@bakablog/markdown/reading';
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
		// 磁盘写满之类的错误会让 SQLite 自己先回滚，再回滚一次只会盖住真正的原因。
		if (db.isTransaction) db.exec('ROLLBACK');
		throw error;
	}
}

/** 按顺序执行，第几个执行完，库的版本就是几。 */
export const migrations = [
	'001-initial',
	'002-comments',
	'003-post-version',
	'004-content-version',
	'005-paper',
	'006-query-indexes',
	'007-login-devices',
	'008-submission-network',
	'009-settings-version',
	'010-upload-tickets',
	'011-visits',
];

function databaseVersion(db: DatabaseSync) {
	return Number(db.prepare('PRAGMA user_version').get()?.user_version);
}

function savedVersion(path: string) {
	using saved = new DatabaseSync(path, { readOnly: true });
	return databaseVersion(saved);
}

function backupBeforeUpgrade(db: DatabaseSync, version: number) {
	const file = db.location();
	if (!file || version < 1 || version >= migrations.length) return;
	const backup = `${file}.v${version}.bak`;
	const existing = lstatSync(backup, { throwIfNoEntry: false });
	if (existing) {
		if (!existing.isFile()) throw new Error('升级备份路径已被占用');
		// 重试只能复用同版本的完整库，不能把同名残片当成删表前的保障。
		using saved = new DatabaseSync(backup, { readOnly: true });
		if (
			databaseVersion(saved) !== version ||
			saved.prepare('PRAGMA quick_check').get()?.quick_check !== 'ok'
		)
			throw new Error('已有升级备份无效或版本不符');
		return;
	}
	// VACUUM 不能在事务内执行，也不保证写完就落盘。落盘后才改成正式文件名，防止重试误用残片。
	const temp = `${backup}.${randomUUID()}.tmp`;
	try {
		db.prepare('VACUUM INTO ?').run(temp);
		const fd = openSync(temp, 'r+');
		try {
			fsyncSync(fd);
		} finally {
			closeSync(fd);
		}
		// 另一个实例可能刚升完级，这时写出的已是新版，不能盖掉它留下的旧版备份。
		if (savedVersion(temp) === version) renameSync(temp, backup);
	} finally {
		rmSync(temp, { force: true });
	}
}

/** 字数的算法改过，文章与它最近一版修订按现在的算法重算；更早的修订只是历史，照旧。 */
function recountWords(db: DatabaseSync) {
	const post = db.prepare('UPDATE posts SET words=? WHERE id=?');
	const revision = db.prepare(
		'UPDATE revisions SET words=? WHERE rowid=(SELECT max(rowid) FROM revisions WHERE post_id=?)',
	);
	for (const { id, body } of db.prepare("SELECT id,data->>'body' AS body FROM posts").all()) {
		const { words } = readBody(String(body)).stats;
		post.run(words, String(id));
		revision.run(words, String(id));
	}
}

export function initialize({ db, now }: Pick<Dependencies, 'db' | 'now'>) {
	db.exec('PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000;');
	backupBeforeUpgrade(db, databaseVersion(db));
	db.exec('PRAGMA journal_mode=WAL');
	transaction(db, () => {
		const version = databaseVersion(db);
		if (version > migrations.length) throw new Error('数据库版本高于当前服务');
		if (version === migrations.length) return;
		for (const name of migrations.slice(version))
			db.exec(readFileSync(new URL(`./migrations/${name}.sql`, import.meta.url), 'utf8'));
		const store = documents(db);
		if (!store.about.count())
			store.about.insert('about', { version: 1, body: '', updatedAt: now().toISOString() });
		const defaults = { categories: ['技术', '生活', '随笔', '游戏'], friendApplyEnabled: true };
		if (version === 0) {
			store.settings.insert('site', {
				version: 1,
				...defaults,
				commentsEnabled: true,
				guestbookEnabled: true,
				title: 'BakaBlog',
				subtitle: '',
				description: '',
				author: { name: '博主', bio: '', avatar: null, links: [] },
				timezone: 'Asia/Shanghai',
				footer: { icp: '', police: '', since: null, note: '' },
				license: 'cc-by-nc-sa',
				analytics: true,
				verification: { google: '', bing: '', baidu: '' },
			});
		} else if (version < 5) {
			db.prepare("UPDATE settings SET data=json_patch(data,?) WHERE id='site'").run(
				JSON.stringify(defaults),
			);
		}
		if (version < 6) recountWords(db);
		db.exec(`PRAGMA user_version=${migrations.length}`);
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
		about: collection(db, 'about', aboutSchema),
		applications: collection(db, 'friend_applications', friendApplicationSchema),
		comments: collection(db, 'comments', adminCommentSchema),
		activity: collection(db, 'activity', activitySchema),
		guide: collection(
			db,
			'writing_guide',
			writingGuideSchema.pick({ version: true, conventions: true }),
		),
		deploySettings: collection(db, 'deploy_settings', deploySettingsSchema),
		deployRecords: collection(db, 'deploy_records', deployRecordSchema),
		posts: collection(db, 'posts', postSchema),
		revisions: collection(db, 'revisions', postRevisionSchema),
		friends: collection(db, 'friends', friendSchema),
		settings: collection(db, 'settings', siteSettingsSchema),
		media: collection(db, 'media', mediaSchema),
	};
}
export type Documents = ReturnType<typeof documents>;
