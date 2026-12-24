import {
	mkdirSync,
	mkdtempDisposableSync,
	readdirSync,
	readFileSync,
	writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { expect, it, vi } from 'vitest';
import { documents, initialize, migrations, transaction } from '../db.ts';

const now = () => new Date('2026-01-01T00:00:00Z');
const time = '2025-12-01T01:23:45.000Z';
const categories = ['技术', '生活', '随笔', '游戏'];
const site = {
	title: '旧站点',
	subtitle: '副标题',
	description: '原说明',
	timezone: 'Asia/Taipei',
	author: { name: '站长', bio: '简介', avatar: null, links: [] },
	footer: { icp: '', police: '', since: 2024, note: '页脚' },
	license: 'reserved',
	analytics: null,
	verification: { google: '', bing: '', baidu: '' },
};
const original = {
	version: 7,
	title: '旧文章',
	summary: '摘要',
	body: '旧正文',
	tags: ['旧标签'],
	channel: 'tech',
	series: { name: '系列', order: 1 },
	cover: null,
	commentsEnabled: false,
	pinned: true,
	canonicalUrl: null,
	status: 'published',
	scheduledAt: null,
	scheduledBy: null,
	publishedAt: time,
	contentUpdatedAt: time,
	previousSlugs: ['former'],
	deletedAt: null,
	createdAt: time,
	updatedAt: time,
};
const page = {
	id: 'page',
	version: 6,
	slug: 'about',
	title: '关于我',
	body: '旧简介',
	showInNav: true,
	sort: 0,
	createdAt: time,
	updatedAt: time,
};
const friend = {
	id: 'friend',
	version: 3,
	name: '友人',
	url: 'https://example.com',
	avatarUrl: null,
	description: '',
	sort: 1,
};

function insert(db: DatabaseSync, table: string, id: string, item: unknown) {
	db.prepare(`INSERT INTO ${table}(id,data) VALUES(?,?)`).run(id, JSON.stringify(item));
}
function oldDatabase(db: DatabaseSync, version: number) {
	for (const name of migrations.slice(0, version))
		db.exec(readFileSync(new URL(`../migrations/${name}.sql`, import.meta.url), 'utf8'));
	db.exec(`PRAGMA user_version=${version}`);
	insert(db, 'settings', 'site', {
		...site,
		...(version >= 2 && { commentsEnabled: false, guestbookEnabled: false }),
		...(version >= 5 && { categories, friendApplyEnabled: true }),
	});
	const { channel, series, pinned, ...paper } = original;
	insert(db, 'posts', 'first', {
		...(version >= 5
			? { ...paper, category: '技术', origin: 'manual' }
			: { ...paper, channel, series, pinned }),
		id: 'first',
		slug: 'first',
		version: version >= 3 ? 7 : undefined,
		commentsEnabled: version >= 2 ? false : undefined,
	});
	insert(db, 'friends', friend.id, { ...friend, version: version >= 4 ? 3 : undefined });
}

it('新库使用默认站名、空关于页和默认开关，重开保留修改', () => {
	using dir = mkdtempDisposableSync(join(tmpdir(), 'blog-new-'));
	using db = new DatabaseSync(join(dir.path, 'cms.sqlite'));
	initialize({ db, now });
	const store = documents(db);
	const settings = store.settings.get('site');
	expect(settings).toMatchObject({
		title: 'BakaBlog',
		categories,
		friendApplyEnabled: true,
		analytics: true,
	});
	expect(db.prepare('SELECT count(*) AS n FROM pending_changes').get()?.n).toBe(0);
	expect(store.about.get('about')).toEqual({
		version: 1,
		body: '',
		updatedAt: now().toISOString(),
	});
	expect(settings.version).toBe(1);
	expect(store.guide.get('guide')).toEqual({ version: 1, conventions: '' });
	expect(store.deploySettings.get('deploy')).toEqual({
		version: 1,
		hookUrl: null,
		autoDeploy: false,
	});
	store.settings.update('site', { ...settings, friendApplyEnabled: false, categories: ['生活'] });
	initialize({ db, now });
	expect(store.settings.get('site')).toMatchObject({
		friendApplyEnabled: false,
		categories: ['生活'],
	});
	expect(readdirSync(dir.path).some((name) => name.endsWith('.bak'))).toBe(false);
});

it.each([1, 2, 3, 4, 5])('从文件库版本 %i 直接升级，备份仍是原版且不会覆盖', (version) => {
	using dir = mkdtempDisposableSync(join(tmpdir(), 'blog-old-'));
	const path = join(dir.path, 'cms.sqlite');
	using db = new DatabaseSync(path);
	oldDatabase(db, version);
	initialize({ db, now });
	const store = documents(db);
	expect(db.prepare('PRAGMA user_version').get()?.user_version).toBe(migrations.length);
	expect(store.settings.get('site')).toEqual({
		...site,
		analytics: true,
		version: 1,
		commentsEnabled: version === 1,
		guestbookEnabled: version === 1,
		categories,
		friendApplyEnabled: true,
	});
	expect(store.posts.get('first')).toMatchObject({
		version: version >= 3 ? 7 : 1,
		commentsEnabled: version === 1,
		category: '技术',
		origin: 'manual',
	});
	expect(store.friends.get('friend')).toEqual({ ...friend, version: version >= 4 ? 3 : 1 });
	expect(store.about.get('about')).toEqual({
		body: '',
		version: 1,
		updatedAt: now().toISOString(),
	});
	const backup = `${path}.v${version}.bak`;
	using before = new DatabaseSync(backup, { readOnly: true });
	expect(before.prepare('PRAGMA user_version').get()?.user_version).toBe(version);
	expect(before.prepare("SELECT data->>'channel' AS ch FROM posts").get()?.ch).toBe(
		version < 5 ? 'tech' : null,
	);
	expect(before.prepare('PRAGMA integrity_check').get()?.integrity_check).toBe('ok');
	initialize({ db, now });
	expect(readdirSync(dir.path).filter((name) => name.endsWith('.bak'))).toHaveLength(1);
});

it.each([
	null,
	{ provider: 'umami', scriptUrl: 'https://stats.example.com/script.js', siteId: 'a' },
])('统计原来填的是 %j，升级后一律是开着的开关，并标为未同步', (analytics) => {
	using db = new DatabaseSync(':memory:');
	oldDatabase(db, 10);
	db.prepare("UPDATE settings SET data=json_set(data,'$.version',4,'$.analytics',json(?))").run(
		JSON.stringify(analytics),
	);
	db.exec('UPDATE deploy_progress SET generation=9');
	initialize({ db, now });
	expect(documents(db).settings.get('site')).toMatchObject({ version: 4, analytics: true });
	expect(db.prepare('SELECT kind,object_id,generation FROM pending_changes').all()).toEqual([
		{ kind: 'settings', object_id: '', generation: 10 },
	]);
	expect(db.prepare('SELECT count(*) AS n FROM visits').get()?.n).toBe(0);
});

it('升级时按现在的算法重算文章与最近一版修订的字数，更早的修订照旧', () => {
	using db = new DatabaseSync(':memory:');
	oldDatabase(db, 5);
	const revise = db.prepare(
		"INSERT INTO revisions(id,data,words,actor_key,opened_at) VALUES(?,?,99,'x',?)",
	);
	for (const id of ['早', '晚'])
		revise.run(id, JSON.stringify({ ...original, id, postId: 'first' }), time);
	db.exec('UPDATE posts SET words=99');
	const words = (table: string) =>
		db
			.prepare(`SELECT words FROM ${table} ORDER BY rowid`)
			.all()
			.map((row) => row.words);
	initialize({ db, now });
	expect(words('posts')).toEqual([3]);
	expect(words('revisions')).toEqual([99, 3]);
	db.exec('UPDATE posts SET words=99');
	initialize({ db, now });
	expect(words('posts')).toEqual([99]);
});

it.each(['目录', '损坏', '版本不符'])('备份路径已有%s时保留原文件并停止升级', (state) => {
	using dir = mkdtempDisposableSync(join(tmpdir(), 'blog-blocked-'));
	const path = join(dir.path, 'cms.sqlite');
	using db = new DatabaseSync(path);
	oldDatabase(db, 4);
	const backup = `${path}.v4.bak`;
	if (state === '目录') mkdirSync(backup);
	else if (state === '损坏') writeFileSync(backup, '残片');
	else {
		using wrong = new DatabaseSync(backup);
		oldDatabase(wrong, 3);
	}
	const original = state === '目录' ? null : readFileSync(backup);
	expect(() => initialize({ db, now })).toThrow();
	expect(db.prepare('PRAGMA user_version').get()?.user_version).toBe(4);
	expect(db.prepare('SELECT count(*) AS n FROM pages').get()?.n).toBe(0);
	if (original) expect(readFileSync(backup)).toEqual(original);
});
it('迁移事务失败后重试也不覆盖已完成的备份', () => {
	using dir = mkdtempDisposableSync(join(tmpdir(), 'blog-retry-'));
	const second = join(dir.path, 'retry.sqlite');
	using retry = new DatabaseSync(second);
	oldDatabase(retry, 4);
	retry.exec(
		"CREATE TRIGGER stop BEFORE UPDATE ON settings BEGIN SELECT RAISE(ABORT,'迁移中断'); END",
	);
	expect(() => initialize({ db: retry, now })).toThrow('迁移中断');
	expect(retry.prepare('PRAGMA user_version').get()?.user_version).toBe(4);
	expect(retry.prepare("SELECT data->>'channel' AS ch FROM posts").get()?.ch).toBe('tech');
	retry.exec('DROP TRIGGER stop');
	insert(retry, 'pages', page.id, page);
	initialize({ db: retry, now });
	expect(documents(retry).about.get('about').body).toBe(page.body);
	using backup = new DatabaseSync(`${second}.v4.bak`, { readOnly: true });
	expect(backup.prepare('SELECT count(*) AS n FROM pages').get()?.n).toBe(0);
});

it('版本四迁移保留公开文章和回收站，按创建记录、最早修订、默认来源依次回填', () => {
	using dir = mkdtempDisposableSync(join(tmpdir(), 'blog-upgrade-'));
	const path = join(dir.path, 'cms.sqlite');
	using db = new DatabaseSync(path);
	db.exec('PRAGMA journal_mode=WAL; PRAGMA wal_autocheckpoint=0');
	oldDatabase(db, 4);
	for (const id of ['second', 'third', 'fourth']) {
		insert(db, 'posts', id, {
			...original,
			id,
			slug: id,
			previousSlugs: [],
			channel: 'life',
			status: 'draft',
			deletedAt: id === 'second' ? time : null,
		});
	}
	db.exec(
		'UPDATE posts SET words=3; UPDATE deploy_progress SET generation=9, published=7, delivered_publication=6',
	);
	insert(db, 'pages', page.id, page);
	insert(db, 'pages', 'other', { ...page, id: 'other', slug: 'other', body: '其他正文' });
	const draft = {
		version: 1,
		status: 'draft',
		publishedAt: null,
		createdAt: time,
		updatedAt: time,
	};
	insert(db, 'notes', 'n', { ...draft, id: 'n', body: '短记正文', images: [] });
	insert(db, 'albums', 'a', {
		...draft,
		id: 'a',
		slug: 'album',
		title: '相册标题',
		description: '',
		period: '',
		place: '',
		cover: null,
		photos: [],
	});
	insert(db, 'projects', 'p', {
		id: 'p',
		version: 1,
		name: '作品名',
		summary: '',
		url: null,
		repo: null,
		cover: null,
		tags: [],
		state: 'active',
		year: null,
		sort: 1,
	});
	const entries = [
		['first', 'post.create', '助手'],
		['second', 'post.create', '管理界面'],
		['third', 'post.update', '管理界面'],
		['n', 'note.create', '助手'],
		['a', 'album.update', '助手'],
		['p', 'project.delete', '管理界面'],
		['page', 'page.update', '管理界面'],
		[null, 'tag.rename', '助手'],
	] as const;
	for (const [subjectId, action, actor] of entries)
		insert(db, 'activity', action + actor, {
			id: action + actor,
			subject: '旧内容',
			subjectId,
			action,
			actor,
			createdAt: time,
		});
	for (const [id, postId, author] of [
		['r1', 'first', '管理界面'],
		['r2', 'second', '助手'],
		['r3', 'third', '助手'],
		['r4', 'third', '管理界面'],
	] as const)
		db.prepare(
			'INSERT INTO revisions(id,data,actor_key,opened_at,sealed,words) VALUES(?,?,?,?,1,3)',
		).run(
			id,
			JSON.stringify({ id, postId, author, createdAt: time, title: '旧文章', body: '旧正文' }),
			author === '管理界面' ? 'session' : 'token:t',
			Date.parse(time),
		);
	const comment = {
		id: 'msg',
		nickname: '读者',
		parentId: null,
		postId: 'first',
		body: '留言',
		website: null,
		status: 'pending',
		isOwner: false,
		createdAt: time,
	};
	insert(db, 'comments', 'msg', comment);
	db.exec(
		"UPDATE comments SET source_hash='source'; INSERT INTO comment_receipts VALUES('source','fingerprint',42)",
	);
	const media = {
		id: 'image',
		filename: '1.png',
		path: '/media/image/1.png',
		mime: 'image/png',
		size: 40,
		width: 1,
		height: 1,
		sha256: 'a'.repeat(64),
		createdAt: time,
	};
	insert(db, 'media', media.id, media);
	const token = {
		id: 't',
		name: '助手',
		scopes: ['content:write'],
		prefix: 'test',
		expiresAt: null,
		lastUsedAt: null,
		createdAt: time,
	};
	db.prepare("INSERT INTO tokens(id,digest,data) VALUES('t','test-digest',?)").run(
		JSON.stringify(token),
	);
	initialize({ db, now });
	const store = documents(db);
	expect(store.posts.list('ORDER BY rowid')).toMatchObject([
		{
			id: 'first',
			origin: 'agent',
			category: '技术',
			version: 7,
			body: '旧正文',
			previousSlugs: ['former'],
		},
		{ id: 'second', origin: 'manual', category: '生活', deletedAt: time },
		{ id: 'third', origin: 'agent', category: '生活' },
		{ id: 'fourth', origin: 'manual', category: '生活' },
	]);
	expect(db.prepare('SELECT sum(words) AS n FROM posts').get()?.n).toBe(12);
	expect(
		db.prepare('SELECT kind,object_id,generation FROM pending_changes ORDER BY kind').all(),
	).toEqual([
		{ kind: 'about', object_id: '', generation: 10 },
		{ kind: 'post', object_id: 'first', generation: 10 },
		{ kind: 'settings', object_id: '', generation: 11 },
	]);
	expect(db.prepare('SELECT published,delivered_publication FROM deploy_progress').get()).toEqual({
		published: 7,
		delivered_publication: 6,
	});
	expect(store.about.list()).toEqual([{ body: page.body, version: page.version, updatedAt: time }]);
	expect(store.activity.list('ORDER BY rowid').map((a) => a.action)).toEqual([
		'post.create',
		'post.create',
		'post.update',
	]);
	expect(store.revisions.list('ORDER BY rowid').map((r) => r.id)).toEqual(['r1', 'r2', 'r3', 'r4']);
	expect(store.comments.list()).toEqual([comment]);
	expect(db.prepare('SELECT source_hash FROM comments').get()?.source_hash).toBe('source');
	expect(db.prepare('SELECT * FROM submission_receipts').get()).toEqual({
		source_hash: 'source',
		network_hash: null,
		fingerprint: 'fingerprint',
		received_at: 42,
	});
	expect(store.media.list()).toEqual([media]);
	expect(db.prepare('SELECT digest,data FROM tokens').get()).toEqual({
		digest: 'test-digest',
		data: JSON.stringify(token),
	});
	expect(db.prepare('PRAGMA foreign_key_check').all()).toEqual([]);
	using before = new DatabaseSync(`${path}.v4.bak`, { readOnly: true });
	for (const [table, n] of [
		['pages', 2],
		['albums', 1],
		['notes', 1],
		['projects', 1],
	] as const) {
		expect(db.prepare('SELECT 1 FROM sqlite_master WHERE name=?').get(table)).toBeUndefined();
		expect(before.prepare(`SELECT count(*) AS n FROM ${table}`).get()?.n).toBe(n);
	}
});

it('另一个实例抢先升完级时，后写出的新版不会盖掉旧版备份', () => {
	using dir = mkdtempDisposableSync(join(tmpdir(), 'blog-race-'));
	const path = join(dir.path, 'cms.sqlite');
	using db = new DatabaseSync(path);
	oldDatabase(db, 4);
	using other = new DatabaseSync(path);
	const prepare = db.prepare.bind(db);
	vi.spyOn(db, 'prepare').mockImplementation((sql) => {
		if (sql.startsWith('VACUUM')) initialize({ db: other, now });
		return prepare(sql);
	});
	initialize({ db, now });
	using backup = new DatabaseSync(`${path}.v4.bak`, { readOnly: true });
	expect(backup.prepare('PRAGMA user_version').get()?.user_version).toBe(4);
	expect(readdirSync(dir.path).filter((name) => name.endsWith('.tmp'))).toEqual([]);
});

it('内存库升级跳过文件备份，过高版本拒绝启动', () => {
	using db = new DatabaseSync(':memory:');
	oldDatabase(db, 2);
	initialize({ db, now });
	expect(db.prepare('PRAGMA user_version').get()?.user_version).toBe(migrations.length);
	const newer = migrations.length + 1;
	db.exec(`PRAGMA user_version=${newer}`);
	expect(() => initialize({ db, now })).toThrow('数据库版本高于当前服务');
	expect(db.prepare('PRAGMA user_version').get()?.user_version).toBe(newer);
});

it('SQLite 自己先回滚时，抛出的仍是原来的错误', () => {
	using db = new DatabaseSync(':memory:');
	db.exec(`CREATE TABLE t(n);
		CREATE TRIGGER full BEFORE INSERT ON t BEGIN SELECT RAISE(ROLLBACK,'磁盘已满'); END`);
	expect(() => transaction(db, () => db.exec('INSERT INTO t VALUES(1)'))).toThrow('磁盘已满');
	expect(db.isTransaction).toBe(false);
});
