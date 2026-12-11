import { createHash } from 'node:crypto';
import {
	closeSync,
	createReadStream,
	existsSync,
	mkdirSync,
	openSync,
	rmSync,
	writeFileSync,
} from 'node:fs';
import { basename, join } from 'node:path';
import { Readable } from 'node:stream';
import { buildPath, type Media, mediaSchema } from '@bakablog/contract';
import type { Context } from 'hono';
import { imageSize } from 'image-size';
import { readBytes } from './body.ts';
import { type Documents, transaction } from './db.ts';
import type { Dependencies } from './deps.ts';
import { ApiError, invalid, missing } from './errors.ts';
import { mediaOwners } from './references.ts';

function isAvif(bytes: Buffer) {
	if (bytes.length < 16 || bytes.toString('latin1', 4, 8) !== 'ftyp') return false;
	const end = bytes.readUInt32BE(0);
	if (end < 16 || end > bytes.length) return false;
	for (let offset = 8; offset + 4 <= end; offset += 4) {
		if (offset !== 12 && ['avif', 'avis'].includes(bytes.toString('latin1', offset, offset + 4)))
			return true;
	}
	return false;
}

function imageInfo(bytes: Buffer) {
	let mime: Media['mime'];
	if (bytes.subarray(0, 8).equals(Buffer.from('89504e470d0a1a0a', 'hex'))) mime = 'image/png';
	else if (bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255) mime = 'image/jpeg';
	else if (['GIF87a', 'GIF89a'].includes(bytes.toString('latin1', 0, 6))) mime = 'image/gif';
	else if (bytes.toString('latin1', 0, 4) === 'RIFF' && bytes.toString('latin1', 8, 12) === 'WEBP')
		mime = 'image/webp';
	else if (isAvif(bytes)) mime = 'image/avif';
	else return invalid('file', '不支持此图片类型');
	try {
		const { width, height } = imageSize(bytes);
		if (width > 0 && height > 0) return { mime, width, height };
	} catch {
		/* 损坏的图片按字段错误返回。 */
	}
	return invalid('file', '无法读取图片尺寸');
}

function filename(original: string, mime: Media['mime']) {
	const leaf = basename(original.replaceAll('\\', '/')).normalize('NFKC');
	const stem =
		Array.from(
			leaf
				.replace(/\.[^.]*$/, '')
				.replace(/[^\p{L}\p{N}_-]+/gu, '-')
				.replace(/^-+|-+$/g, ''),
		)
			.slice(0, 70)
			.join('') || 'image';
	const safe = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])$/i.test(stem) ? `_${stem}` : stem;
	return `${safe}.${mime === 'image/jpeg' ? 'jpg' : mime.slice(6)}`;
}

export function mediaFiles(deps: Dependencies, store: Documents) {
	const { db, mediaDir } = deps;
	const limit = deps.config.maxUploadBytes ?? 15 * 1024 * 1024;
	if (!Number.isSafeInteger(limit) || limit < 1) throw new Error('上传大小上限无效');
	mkdirSync(mediaDir, { recursive: true });
	function filePath(id: string) {
		if (!/^[a-zA-Z0-9_-]+$/.test(id)) throw new Error('媒体 ID 无法作为文件名');
		return join(mediaDir, id);
	}
	function cleanup(id?: string) {
		transaction(db, () => {
			const pending =
				id === undefined
					? db.prepare('SELECT id FROM file_cleanup').all()
					: db.prepare('SELECT id FROM file_cleanup WHERE id=?').all(id);
			for (const row of pending) {
				const id = String(row.id);
				rmSync(filePath(id), { force: true });
				db.prepare('DELETE FROM file_cleanup WHERE id=?').run(id);
			}
		});
	}
	cleanup();
	function save(data: Buffer, original: string) {
		if (data.length > limit) throw new ApiError('payload_too_large', '图片超过大小限制');
		const info = imageInfo(data);
		const sha256 = createHash('sha256').update(data).digest('hex');
		const [existing] = store.media.list('WHERE sha256=?', sha256);
		if (existing) return existing;
		const id = deps.newId();
		const path = filePath(id);
		const name = filename(original, info.mime);
		const record = mediaSchema.parse({
			id,
			filename: name,
			...info,
			size: data.length,
			sha256,
			path: buildPath('mediaFile', { id, filename: name }),
			createdAt: deps.now().toISOString(),
		});
		// 写文件前提交清理标记。中断时 SQLite 回滚元数据，重启后可准确回收文件。
		for (;;) {
			transaction(db, () => {
				if (existsSync(path) || store.media.count('WHERE id=?', id))
					throw new Error('生成的媒体 ID 已存在');
				db.prepare('INSERT INTO file_cleanup VALUES(?)').run(id);
			});
			try {
				const saved = transaction(db, () => {
					// 另一实例可能刚启动并已回收这个标记，此时重新登记。
					if (!db.prepare('DELETE FROM file_cleanup WHERE id=?').run(id).changes) return;
					const [duplicate] = store.media.list('WHERE sha256=?', sha256);
					if (duplicate) return duplicate;
					const fd = openSync(path, 'wx');
					try {
						writeFileSync(fd, data);
					} finally {
						closeSync(fd);
					}
					return store.media.insert(id, record);
				});
				if (saved) return saved;
			} catch (error) {
				cleanup(id);
				throw error;
			}
		}
	}

	return {
		save,
		limit,
		async upload(c: Context) {
			const type = c.req.header('Content-Type') ?? '';
			if (!/^multipart\/form-data\s*;/i.test(type)) invalid('file', '需要 multipart 表单');
			const bytes = await readBytes(c, limit + 64 * 1024);
			let form: FormData;
			try {
				form = await new Response(bytes, { headers: { 'Content-Type': type } }).formData();
			} catch {
				return invalid('file', '无法解析上传表单');
			}
			for (const key of form.keys()) if (key !== 'file') invalid(key, '未知字段');
			const [file, ...others] = form.getAll('file');
			if (!(file instanceof File) || others.length) return invalid('file', '请提供一个图片文件');
			if (file.size > limit) throw new ApiError('payload_too_large', '图片超过大小限制');
			const data = Buffer.from(await file.arrayBuffer());
			return save(data, file.name);
		},
		remove(id: string) {
			transaction(db, () => {
				store.media.get(id);
				const owners = mediaOwners(store, id);
				if (owners.length) throw new ApiError('conflict', `媒体正在被引用：${owners.join('、')}`);
				store.media.remove(id);
				db.prepare('INSERT INTO file_cleanup VALUES(?)').run(id);
			});
			cleanup(id);
		},
		file(id: string, name: string, head: boolean) {
			const record = store.media.get(id);
			if (record.filename !== name) missing();
			const path = filePath(record.id);
			const stream = head
				? null
				: (Readable.toWeb(
						createReadStream(path, { fd: openSync(path, 'r') }),
					) as ReadableStream<Uint8Array>);
			return new Response(stream, {
				headers: {
					'Content-Type': record.mime,
					'Content-Length': String(record.size),
					'X-Content-Type-Options': 'nosniff',
					'Cache-Control': 'public, max-age=31536000, immutable',
				},
			});
		},
	};
}
