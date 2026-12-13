import { existsSync, mkdtempSync, readdirSync, rmSync, unlinkSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { crc32 } from 'node:zlib';
import * as c from '@bakablog/contract';
import { expect, it, vi } from 'vitest';
import { cleanupBackups } from '../backup.ts';
import { draft, failure, fixture, picture, success } from './fixture.ts';

vi.mock('node:fs', async (original) => {
	const fs = await original<typeof import('node:fs')>();
	return { ...fs, rmSync: vi.fn(fs.rmSync) };
});

// 从中央目录定位每个文件，逐项验证名称、长度与 CRC，不依赖生成器的条目遍历。
function unpack(bytes: Buffer) {
	const end = bytes.length - 22;
	expect(bytes.readUInt32LE(end)).toBe(0x06054b50);
	const count = bytes.readUInt16LE(end + 10);
	let offset = bytes.readUInt32LE(end + 16);
	const entries = new Map<string, Buffer>();
	for (let i = 0; i < count; i++) {
		expect(bytes.readUInt32LE(offset)).toBe(0x02014b50);
		expect(bytes.readUInt16LE(offset + 10)).toBe(0);
		const size = bytes.readUInt32LE(offset + 24),
			length = bytes.readUInt16LE(offset + 28);
		const name = bytes.toString('utf8', offset + 46, offset + 46 + length);
		const local = bytes.readUInt32LE(offset + 42);
		expect(bytes.readUInt32LE(local)).toBe(0x04034b50);
		const start = local + 30 + bytes.readUInt16LE(local + 26) + bytes.readUInt16LE(local + 28);
		const data = bytes.subarray(start, start + size);
		expect(crc32(data)).toBe(bytes.readUInt32LE(offset + 16));
		expect(entries.has(name)).toBe(false);
		entries.set(name, data);
		offset += 46 + length + bytes.readUInt16LE(offset + 30) + bytes.readUInt16LE(offset + 32);
	}
	expect(offset).toBe(end);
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
		c.commentReceivedSchema,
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
	const page = await success(
		c.pageSchema,
		f.request('pageCreate', {
			data: { slug: 'today', title: '今日', body, showInNav: false, sort: 2 },
		}),
		201,
	);
	const note = await success(
		c.noteSchema,
		f.request('noteCreate', { data: { body: '备份短记', status: 'draft' } }),
		201,
	);
	const album = await success(
		c.albumSchema,
		f.request('albumCreate', { data: { title: '空相册' } }),
		201,
	);
	const friend = await success(
		c.friendSchema,
		f.request('friendCreate', {
			data: { name: '友人', url: 'https://example.com', avatarUrl: null, description: '', sort: 0 },
		}),
		201,
	);
	const project = await success(
		c.projectSchema,
		f.request('projectCreate', {
			data: {
				name: '样例',
				summary: '',
				url: null,
				repo: null,
				cover: null,
				tags: [],
				state: 'active',
				year: null,
				sort: 0,
			},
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
			'posts/entry.md',
			'pages/about.md',
			'pages/today.md',
			`media/${media.id}/书影.gif`,
		].sort(),
	);
	const content = JSON.parse(files.get('content.json')?.toString() ?? '');
	expect(Object.keys(content).sort()).toEqual(
		[
			'site',
			'conventions',
			'posts',
			'revisions',
			'comments',
			'notes',
			'albums',
			'projects',
			'friends',
			'pages',
			'media',
		].sort(),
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
		notes: [note],
		albums: [album],
		projects: [project],
		friends: [friend],
		media: [media],
		site: { title: '忘却之庭' },
	});
	expect(content.revisions.map((r: c.PostRevision) => r.body)).toEqual([body, '第二版']);
	expect(content.pages).toContainEqual(page);
	expect(files.get('posts/entry.md')?.toString()).toContain(
		`title: ${JSON.stringify(post.title)}\n`,
	);
	expect(files.get('pages/today.md')?.toString()).toContain(`\n---\n\n${body}`);
	const original = picture(55).get('file') as File;
	expect(files.get(`media/${media.id}/书影.gif`)).toEqual(
		Buffer.from(await original.arrayBuffer()),
	);
	for (const secret of [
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

it('ZIP 传输中读失败时中断流，日志和适配器收到的错误均不带内部路径', async () => {
	const logger = { error: vi.fn() };
	const f = await fixture({}, { logger });
	await f.login();
	const response = await f.request('backupDownload');
	const dir = join(f.mediaDir, readdirSync(f.mediaDir)[0] ?? '');
	// 第一项是 content.json，拿走后续页面的暂存文件，让读取在送出文件头之后失败。
	const page = readdirSync(dir).find((name) => /^\d+$/.test(name));
	if (!page) throw new Error('缺少暂存页面');
	unlinkSync(join(dir, page));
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
