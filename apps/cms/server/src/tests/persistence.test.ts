import { existsSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { mediaSchema } from '@bakablog/contract';
import { expect, it } from 'vitest';
import { createApp } from '../app.ts';
import { migrations } from '../db.ts';
import { fixture, origin, picture, readerOrigin } from './fixture.ts';

it('文件库开启外键与 WAL，重新打开保留会话和媒体并清理中断的文件操作', async () => {
	const f = await fixture();
	const path = join(f.mediaDir, 'cms.sqlite');
	const mediaDir = join(f.mediaDir, 'media');
	let db = new DatabaseSync(path);
	try {
		const app = createApp({ ...f.deps, db, mediaDir });
		expect(db.prepare('PRAGMA journal_mode').get()?.journal_mode).toBe('wal');
		expect(db.prepare('PRAGMA foreign_keys').get()?.foreign_keys).toBe(1);
		expect(db.prepare('PRAGMA user_version').get()?.user_version).toBe(migrations.length);
		const login = await app.request(
			'/api/auth/login',
			{
				method: 'POST',
				headers: { Origin: origin, 'Content-Type': 'application/json' },
				body: JSON.stringify({ password: '测试用密码' }),
			},
			{ incoming: { socket: { remoteAddress: '192.0.2.1' } } },
		);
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
		).toEqual({ authenticated: true, readerOrigin });
		const bytes = await reopened.request(record.path);
		expect(bytes.status).toBe(200);
		expect((await bytes.arrayBuffer()).byteLength).toBe(record.size);
	} finally {
		db.close();
	}
});
