import {
	existsSync,
	linkSync,
	mkdtempSync,
	readdirSync,
	rmSync,
	truncateSync,
	unlinkSync,
	writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { crc32 } from 'node:zlib';
import * as c from '@bakablog/contract';
import { expect, it, vi } from 'vitest';
import { cleanupBackups } from '../backup.ts';
import { zip } from '../zip.ts';
import { draft, failure, fixture, picture, success } from './fixture.ts';

vi.mock('node:fs', async (original) => {
	const fs = await original<typeof import('node:fs')>();
	return { ...fs, rmSync: vi.fn(fs.rmSync), linkSync: vi.fn(fs.linkSync) };
});

// 从中央目录定位每个文件，逐项验证名称、长度与 CRC，不依赖生成器的条目遍历。
// 改用 ZIP64 扩展的字段记进 extended。
function unpack(bytes: Buffer, extended: string[] = []) {
	const end = bytes.length - 22;
	expect(bytes.readUInt32LE(end)).toBe(0x06054b50);
	const long = (at: number) => Number(bytes.readBigUInt64LE(at));
	let count = bytes.readUInt16LE(end + 10);
	let offset = bytes.readUInt32LE(end + 16);
	let limit = end;
	// 字段写满就去 ZIP64 的记录里找。
	if (offset === 0xffffffff) {
		expect(count).toBe(0xffff);
		expect(bytes.readUInt32LE(end - 20)).toBe(0x07064b50);
		limit = long(end - 12);
		expect(bytes.readUInt32LE(limit)).toBe(0x06064b50);
		expect(long(limit + 4)).toBe(44);
		count = long(limit + 32);
		offset = long(limit + 48);
		expect(long(limit + 40)).toBe(limit - offset);
	}
	const entries = new Map<string, Buffer>();
	for (let i = 0; i < count; i++) {
		expect(bytes.readUInt32LE(offset)).toBe(0x02014b50);
		expect(bytes.readUInt16LE(offset + 10)).toBe(0);
		const length = bytes.readUInt16LE(offset + 28);
		let extra = offset + 46 + length + 4;
		const value = (at: number, field: string) => {
			const short = bytes.readUInt32LE(at);
			if (short !== 0xffffffff) return short;
			extra += 8;
			extended.push(`${i} ${field}`);
			return long(extra - 8);
		};
		const size = value(offset + 24, '大小');
		expect(value(offset + 20, '压缩后')).toBe(size);
		const name = bytes.toString('utf8', offset + 46, offset + 46 + length);
		const local = value(offset + 42, '位置');
		expect(bytes.readUInt32LE(local)).toBe(0x04034b50);
		const start = local + 30 + bytes.readUInt16LE(local + 26) + bytes.readUInt16LE(local + 28);
		const data = bytes.subarray(start, start + size);
		expect(crc32(data)).toBe(bytes.readUInt32LE(offset + 16));
		expect(entries.has(name)).toBe(false);
		entries.set(name, data);
		offset += 46 + length + bytes.readUInt16LE(offset + 30) + bytes.readUInt16LE(offset + 32);
	}
	expect(offset).toBe(limit);
	return entries;
}

it.each(['trashPostPurge', 'activityList', 'backupDownload', 'writingGuideUpdate'] as const)(
	'全权限令牌仍不能访问会话接口 %s',
	async (name) => {
		const f = await fixture();
		await f.login();
		const params = {
			id: (await success(c.postSchema, f.request('postCreate', { data: draft }), 201)).id,
		};
		expect((await f.request('postDelete', { params })).status).toBe(204);
		const auth = `Bearer ${(await f.token(c.tokenScopeSchema.options)).token}`;
		await failure(
			f.request(name, {
				params,
				auth,
				...(name === 'writingGuideUpdate' && { data: { conventions: '变更' } }),
			}),
			403,
			'forbidden',
		);
	},
);

it('备份可解包、固定读取时刻、包含回收站和历史，凭据及操作记录不入包', async () => {
	const f = await fixture({ hookOrigins: ['https://example.com'] });
	const cookie = await f.login();
	const token = await f.token(c.tokenScopeSchema.options);
	const hook = 'https://example.com/private-backup-test';
	await success(
		c.deploySettingsSchema,
		f.request('deploySettingsUpdate', { data: { autoDeploy: false, hookUrl: hook } }),
	);
	await success(
		c.writingGuideSchema,
		f.request('writingGuideUpdate', { data: { conventions: '写作约定' } }),
	);
	await success(
		c.submissionReceivedSchema,
		f.request('commentSubmit', { data: { nickname: '读者', body: '备份留言', postId: null } }),
	);
	const { items: comments } = await success(c.commentListResponseSchema, f.request('commentList'));
	const hash = f.db.prepare('SELECT source_hash FROM comments').get()?.source_hash;
	const body = '一段正文\n---\n第二行';
	const post = await success(
		c.postSchema,
		f.request('postCreate', {
			data: {
				...draft,
				slug: 'entry',
				title: '用「引号」: "标题"',
				body,
				canonicalUrl: 'https://example.com/original',
			},
		}),
		201,
	);
	const params = { id: post.id };
	f.tick(600_001);
	await success(
		c.postSchema,
		f.request('postUpdate', { params, data: { expectedVersion: 1, body: '第二版' } }),
	);
	expect((await f.request('postDelete', { params })).status).toBe(204);
	const media = await success(
		c.mediaSchema,
		f.request('mediaUpload', { form: picture(55, '书影.gif') }),
		201,
	);
	const about = await success(
		c.aboutSchema,
		f.request('aboutUpdate', { data: { body, expectedVersion: 1 } }),
	);
	const email = 'private@example.com';
	await success(
		c.submissionReceivedSchema,
		f.request('friendApply', {
			data: { name: '未审申请', url: 'https://example.com', email, description: '待审简介' },
		}),
	);
	expect(
		(await success(c.friendApplicationListResponseSchema, f.request('friendApplicationList')))
			.items[0]?.email,
	).toBe(email);
	const friend = await success(
		c.friendSchema,
		f.request('friendCreate', {
			data: { name: '友人', url: 'https://example.com', avatarUrl: null, description: '', sort: 0 },
		}),
		201,
	);
	const res = await f.request('backupDownload');
	const abandoned = mkdtempSync(join(f.mediaDir, '.backup-'));
	cleanupBackups(f.deps);
	expect(existsSync(abandoned)).toBe(false);
	expect(res.headers.get('Content-Type')).toBe('application/zip');
	expect(res.headers.get('Content-Disposition')).toBe(
		'attachment; filename="bakablog-backup-20260101-001000.zip"',
	);
	expect((await f.request('mediaDelete', { params: { id: media.id } })).status).toBe(204);
	expect((await f.request('trashPostPurge', { params })).status).toBe(204);
	const bytes = Buffer.from(await res.arrayBuffer()),
		files = unpack(bytes);
	expect([...files.keys()].sort()).toEqual(
		[
			'content.json',
			'visits.csv',
			'posts/entry.md',
			'about.md',
			`media/${media.id}/书影.gif`,
		].sort(),
	);
	const content = JSON.parse(files.get('content.json')?.toString() ?? '');
	expect(Object.keys(content).sort()).toEqual(
		['site', 'conventions', 'posts', 'revisions', 'comments', 'about', 'friends', 'media'].sort(),
	);
	expect(content.comments).toEqual(
		comments.map(
			({
				postTitle: _title,
				postStatus: _status,
				canSpamSource: _source,
				parentNickname: _parent,
				floor: _floor,
				...stored
			}) => stored,
		),
	);
	expect(files.get('content.json')?.toString()).not.toContain(String(hash));
	expect(content).toMatchObject({
		conventions: '写作约定',
		posts: [{ id: post.id, deletedAt: f.deps.now().toISOString() }],
		about,
		friends: [friend],
		media: [media],
		site: { title: 'BakaBlog' },
	});
	expect(content.revisions.map((r: c.PostRevision) => r.body)).toEqual([body, '第二版']);
	expect(files.get('posts/entry.md')?.toString()).toContain(
		`title: ${JSON.stringify(post.title)}\n`,
	);
	expect(files.get('about.md')?.toString()).toContain(`\n---\n\n${body}`);
	const original = picture(55).get('file') as File;
	expect(files.get(`media/${media.id}/书影.gif`)).toEqual(
		Buffer.from(await original.arrayBuffer()),
	);
	for (const secret of [
		email,
		'未审申请',
		'待审简介',
		token.token,
		token.record.prefix,
		cookie.split(';')[0]?.split('=')[1] ?? '',
		hook,
		f.deps.config.passwordHash,
		'测试用密码',
		'auth.login',
		String(f.db.prepare('SELECT digest FROM sessions').get()?.digest),
		String(f.db.prepare('SELECT digest FROM tokens').get()?.digest),
	])
		expect(bytes.includes(Buffer.from(secret))).toBe(false);
	expect(readdirSync(f.mediaDir)).toEqual([]);
	const head = await f.app.request('/api/backup', {
		method: 'HEAD',
		headers: { cookie: cookie.split(';')[0] ?? '' },
	});
	expect(head.status).toBe(200);
	expect(readdirSync(f.mediaDir)).toEqual([]);
	const interrupted = await f.request('backupDownload');
	await interrupted.body?.cancel();
	expect(readdirSync(f.mediaDir)).toEqual([]);
});

it('访问记录写成一份表格，含逗号的地址不串列，像公式的不会算，不带访客编号', async () => {
	const f = await fixture();
	await f.login();
	const csv = async () => {
		const res = await f.request('backupDownload');
		return unpack(Buffer.from(await res.arrayBuffer()))
			.get('visits.csv')
			?.toString();
	};
	const head =
		'\uFEFFtime,day,hour,page,post_id,path,source,link,device,browser,system,seconds,depth\n';
	expect(await csv()).toBe(head);
	const id = 'f3f7b0de-30a5-4b8e-9b53-0f2b5b7e2a10';
	const reader = { auth: '', headers: { 'User-Agent': 'Mozilla/5.0 (X11; Linux) Firefox/140.0' } };
	await f.request('visitStart', {
		...reader,
		data: {
			id,
			page: { kind: 'missing', path: '/a,"b"' },
			referrer: 'https://example.net/x',
			device: 'desktop',
		},
	});
	await f.request('visitProgress', { ...reader, params: { id }, data: { seconds: 12, depth: 0 } });
	const line =
		'2026-01-01T00:00:00Z,2026-01-01,8,missing,,"/a,""b""",example.net,https://example.net/x,电脑,Firefox,Linux,12,0\n';
	expect(await csv()).toBe(head + line);
	// 分块写出时不丢行、不断行。
	f.db.exec(`INSERT INTO visits
		WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i+1 FROM n WHERE i<1999)
		SELECT 'copy-'||i,day,hour,at,visitor,page,referrer,client,seconds,depth FROM visits,n`);
	expect(await csv()).toBe(head + line.repeat(2000));
	// 等号开头的字，表格软件会当成公式算。
	f.db.exec("UPDATE visit_referrers SET source='=1+1'");
	expect(await csv()).toContain(",'=1+1,https://example.net/x,");
});

it('ZIP 传输中读失败时中断流，日志和适配器收到的错误均不带内部路径', async () => {
	const logger = { error: vi.fn() };
	const f = await fixture({}, { logger });
	await f.login();
	const response = await f.request('backupDownload');
	const dir = join(f.mediaDir, readdirSync(f.mediaDir)[0] ?? '');
	unlinkSync(join(dir, 'about.md'));
	if (!response.body) throw new Error('缺少 ZIP 响应流');
	const reader = response.body.getReader();
	expect((await reader.read()).value?.length).toBeGreaterThan(0);
	async function finish() {
		while (!(await reader.read()).done) {
			/* 继续读取 ZIP */
		}
	}
	await expect(finish()).rejects.toMatchObject({
		message: '备份传输中断',
		stack: '备份传输中断',
		code: 'ERR_STREAM_PREMATURE_CLOSE',
	});
	expect(logger.error).toHaveBeenCalledWith(expect.objectContaining({ cause: 'ENOENT' }));
	expect(JSON.stringify(logger.error.mock.calls)).not.toContain('.backup-');
	expect(existsSync(dir)).toBe(false);
});

it('主库写锁被另一连接占用时取消备份也会释放目录锁并回收固定文件', async () => {
	const f = await fixture();
	await f.login();
	const media = await success(c.mediaSchema, f.request('mediaUpload', { form: picture(8) }), 201);
	const response = await f.request('backupDownload');
	const other = new DatabaseSync(String(f.db.prepare('PRAGMA database_list').get()?.file));
	try {
		f.db.exec('PRAGMA busy_timeout=0');
		other.exec('BEGIN IMMEDIATE');
		await response.body?.cancel();
		expect(readdirSync(f.mediaDir)).toEqual([media.id]);
	} finally {
		other.close();
	}
});

it('备份目录删除失败仍释放锁，下一次启动回收残留', async () => {
	const logger = { error: vi.fn() };
	const f = await fixture({}, { logger });
	await f.login();
	const response = await f.request('backupDownload');
	const [dir] = readdirSync(f.mediaDir);
	vi.mocked(rmSync).mockImplementationOnce(() => {
		throw Object.assign(new Error('目录占用'), { code: 'EBUSY' });
	});
	await response.body?.cancel();
	expect(readdirSync(f.mediaDir)).toEqual([dir]);
	expect(logger.error).toHaveBeenCalledWith(expect.objectContaining({ cause: 'EBUSY' }));
	await f.restart();
	expect(readdirSync(f.mediaDir)).toEqual([]);
});

it('丢了的和不完整的媒体不打进备份，另列清单并记日志，其余照常；取图回 404', async () => {
	const logger = { error: vi.fn() };
	const f = await fixture({}, { logger });
	await f.login();
	const upload = (n: number) =>
		success(c.mediaSchema, f.request('mediaUpload', { form: picture(n) }), 201);
	const [gone, cut, kept] = [await upload(1), await upload(2), await upload(3)];
	const whole = await f.request('backupDownload');
	expect(whole.headers.get(c.MISSING_MEDIA_HEADER)).toBe('0');
	expect(unpack(Buffer.from(await whole.arrayBuffer())).has('missing.txt')).toBe(false);
	unlinkSync(join(f.mediaDir, gone.id));
	truncateSync(join(f.mediaDir, cut.id), 10);
	const response = await f.request('backupDownload');
	expect(response.headers.get(c.MISSING_MEDIA_HEADER)).toBe('2');
	const entries = unpack(Buffer.from(await response.arrayBuffer()));
	const name = ({ id, filename }: c.Media) => `media/${id}/${filename}`;
	expect([...entries.keys()].filter((key) => key.startsWith('media/'))).toEqual([name(kept)]);
	expect(entries.get('missing.txt')?.toString().split('\n').slice(2, 4)).toEqual([
		name(gone),
		name(cut),
	]);
	expect(logger.error).toHaveBeenCalledTimes(1);
	expect(logger.error.mock.lastCall?.[0]).toMatchObject({ cause: expect.stringContaining('2 个') });

	for (const { id, filename } of [gone, cut])
		for (const method of ['GET', 'HEAD'])
			expect(
				(await f.app.request(c.buildPath('mediaFile', { id, filename }), { method })).status,
			).toBe(404);
	const params = { id: kept.id, filename: kept.filename };
	expect((await f.request('mediaFile', { params })).status).toBe(200);
});

it('磁盘不支持硬链接时改为复制，别的错误照旧报出来', async () => {
	const f = await fixture({}, { logger: { error: vi.fn() } });
	await f.login();
	const media = await success(c.mediaSchema, f.request('mediaUpload', { form: picture(1) }), 201);
	const refuse = (code: string) =>
		vi.mocked(linkSync).mockImplementationOnce(() => {
			throw Object.assign(new Error('不行'), { code });
		});
	refuse('EXDEV');
	const entries = unpack(Buffer.from(await (await f.request('backupDownload')).arrayBuffer()));
	expect(entries.get(`media/${media.id}/${media.filename}`)?.length).toBe(media.size);
	refuse('EACCES');
	await failure(f.request('backupDownload'), 500, 'internal');
	expect(readdirSync(f.mediaDir)).toEqual([media.id]);
});

it('等数据时取消下载不算出错', async () => {
	const logger = { error: vi.fn() };
	const f = await fixture({}, { logger });
	await f.login();
	const response = await f.request('backupDownload');
	const reader = response.body?.getReader();
	await reader?.read();
	const pending = reader?.read();
	await reader?.cancel();
	await pending;
	await new Promise(setImmediate);
	expect(logger.error).not.toHaveBeenCalled();
	expect(readdirSync(f.mediaDir)).toEqual([]);
});

it('文件太大或太多时改用 ZIP64，读出来仍是原样', async () => {
	const dir = mkdtempSync(join(tmpdir(), 'bakablog-zip-'));
	try {
		const files = ['一', '二'.repeat(40), '三'].map((text, i) => {
			const path = join(dir, String(i));
			writeFileSync(path, text);
			return { name: `${i}.txt`, path, size: Buffer.byteLength(text) };
		});
		const pack = async (limits?: Parameters<typeof zip>[2]) => {
			const parts: Uint8Array[] = [];
			for await (const part of zip(files, new Date(), limits)) parts.push(part);
			return Buffer.concat(parts);
		};
		const plain = await pack();
		expect(plain.readUInt32LE(plain.length - 6)).not.toBe(0xffffffff);
		for (const [limits, fields] of [
			[{ many: 3 }, []],
			[{ large: 100 }, ['1 大小', '1 压缩后', '2 位置']],
			[
				{ large: 1, many: 1 },
				['0 大小', '0 压缩后', '1 大小', '1 压缩后', '1 位置', '2 大小', '2 压缩后', '2 位置'],
			],
		] as const) {
			const bytes = await pack(limits);
			const extended: string[] = [];
			expect(unpack(bytes, extended)).toEqual(unpack(plain));
			expect(extended).toEqual(fields);
			expect(bytes.readUInt32LE(bytes.length - 6)).toBe(0xffffffff);
		}
	} finally {
		rmSync(dir, { recursive: true });
	}
});
