import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { mediaSchema } from '@bakablog/contract';
import { expect, it } from 'vitest';
import { createApp } from '../app.ts';
import { fixture, origin, picture } from './fixture.ts';

it('文件库开启外键与 WAL，重新打开保留会话和媒体并清理中断的文件操作', async () => {
	const f = await fixture();
	const path = join(f.mediaDir, 'cms.sqlite');
	const mediaDir = join(f.mediaDir, 'media');
	let db = new DatabaseSync(path);
	try {
		const app = createApp({ ...f.deps, db, mediaDir });
		expect(db.prepare('PRAGMA journal_mode').get()?.journal_mode).toBe('wal');
		expect(db.prepare('PRAGMA foreign_keys').get()?.foreign_keys).toBe(1);
		expect(db.prepare('PRAGMA user_version').get()?.user_version).toBe(3);
		const login = await app.request('/api/auth/login', {
			method: 'POST',
			headers: { Origin: origin, 'Content-Type': 'application/json' },
			body: JSON.stringify({ password: '测试用密码' }),
		});
		const cookie = login.headers.get('set-cookie')?.split(';')[0] ?? '';
		const upload = await app.request('/api/media', {
			method: 'POST',
			headers: { cookie, Origin: origin },
			body: picture(2),
		});
		const record = mediaSchema.parse(await upload.json());
		const orphan = join(mediaDir, 'interrupted');
		db.prepare('INSERT INTO file_cleanup VALUES(?)').run('interrupted');
		writeFileSync(orphan, '待清理');
		db.close();
		db = new DatabaseSync(path);
		const reopened = createApp({ ...f.deps, db, mediaDir });
		expect(existsSync(orphan)).toBe(false);
		expect(db.prepare('SELECT count(*) AS n FROM file_cleanup').get()?.n).toBe(0);
		expect(
			await (await reopened.request('/api/auth/session', { headers: { cookie } })).json(),
		).toEqual({ authenticated: true });
		const bytes = await reopened.request(record.path);
		expect(bytes.status).toBe(200);
		expect((await bytes.arrayBuffer()).byteLength).toBe(record.size);
	} finally {
		db.close();
	}
});

it('第一轮数据库升级后保留待部署状态与原有内容', async () => {
	const f = await fixture();
	const db = new DatabaseSync(':memory:');
	try {
		db.exec(readFileSync(new URL('../migrations/001-initial.sql', import.meta.url), 'utf8'));
		db.exec('PRAGMA user_version=1');
		db.prepare('INSERT INTO public_changes VALUES(1,?)').run(f.deps.now().toISOString());
		db.prepare('INSERT INTO pages VALUES(?,?)').run(
			'about',
			JSON.stringify({
				key: 'about',
				title: '关于',
				body: '原有正文',
				updatedAt: f.deps.now().toISOString(),
			}),
		);
		db.prepare("INSERT INTO settings VALUES('site',?)").run(
			JSON.stringify({
				title: '旧站',
				subtitle: '',
				description: '',
				author: { name: '博主', bio: '', avatar: null, links: [] },
			}),
		);
		const app = createApp({ ...f.deps, db });
		const login = await app.request('/api/auth/login', {
			method: 'POST',
			headers: { Origin: origin, 'Content-Type': 'application/json' },
			body: JSON.stringify({ password: '测试用密码' }),
		});
		const headers = { cookie: login.headers.get('set-cookie')?.split(';')[0] ?? '' };
		expect(await (await app.request('/api/stats', { headers })).json()).toMatchObject({
			pendingDeploy: true,
			lastDeploy: null,
		});
		expect(await (await app.request('/api/pages', { headers })).json()).toMatchObject({
			items: [{ slug: 'about', body: '原有正文' }],
		});
	} finally {
		db.close();
	}
});
