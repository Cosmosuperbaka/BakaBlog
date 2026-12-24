import { createHash } from 'node:crypto';
import {
	closeSync,
	createReadStream,
	existsSync,
	mkdirSync,
	openSync,
	rmSync,
	statSync,
	writeFileSync,
} from 'node:fs';
import { basename, join } from 'node:path';
import { Readable } from 'node:stream';
import {
	buildPath,
	type Media,
	type MediaDeleteQuery,
	type MediaUsage,
	maxImagePixels,
	maxMotionPixels,
	type mediaListQuerySchema,
	mediaSchema,
	refusedImage,
} from '@bakablog/contract';
import type { Context } from 'hono';
import sharp, { type Metadata } from 'sharp';
import type { z } from 'zod';
import { activity } from './activity.ts';
import { readBytes } from './body.ts';
import { type Documents, transaction } from './db.ts';
import type { Dependencies } from './deps.ts';
import { ApiError, invalid, missing, report } from './errors.ts';
import { mediaReferences } from './references.ts';

/** AVIF 与 HEIC 用同一种容器，凭开头列出的格式名区分；别的文件没有这一段。 */
function container(bytes: Buffer) {
	if (bytes.length < 16 || bytes.toString('latin1', 4, 8) !== 'ftyp') return 'other';
	const end = Math.min(bytes.readUInt32BE(0), 256);
	const names = bytes.toString('latin1', 8, end).match(/.{4}/gs) ?? [];
	// AVIF 里也写着 mif1，所以先认它。
	if (names.some((name) => /^avi[fs]$/.test(name))) return 'avif';
	return names.some((name) => /^(?:he[iv][cmsx]|m[is]f1)$/.test(name)) ? 'heic' : 'other';
}

async function imageInfo(bytes: Buffer) {
	let mime: Media['mime'];
	if (bytes.subarray(0, 8).equals(Buffer.from('89504e470d0a1a0a', 'hex'))) mime = 'image/png';
	else if (bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255) mime = 'image/jpeg';
	else if (['GIF87a', 'GIF89a'].includes(bytes.toString('latin1', 0, 6))) mime = 'image/gif';
	else if (bytes.toString('latin1', 0, 4) === 'RIFF' && bytes.toString('latin1', 8, 12) === 'WEBP')
		mime = 'image/webp';
	else {
		const kind = container(bytes);
		if (kind !== 'avif') return invalid('file', refusedImage[kind]);
		mime = 'image/avif';
	}
	// 仅在读取文件头时放开限制，以便按显示方向记录尺寸并显式判断像素总数。
	let metadata: Metadata;
	try {
		metadata = await sharp(bytes, { limitInputPixels: false }).metadata();
	} catch {
		return invalid('file', '图片损坏或无法解码');
	}
	const { pages = 1, autoOrient } = metadata;
	const { width, height } = autoOrient;
	if (width * height > maxImagePixels)
		return invalid(
			'file',
			`图片像素超过上限（宽 × 高最多 ${maxImagePixels} 像素），请缩小尺寸后再上传`,
		);
	if (width * height * pages > maxMotionPixels)
		return invalid(
			'file',
			`动图太大（宽 × 高 × 帧数最多 ${maxMotionPixels} 像素），请剪短或缩小尺寸后再上传`,
		);
	// 用带硬上限的新实例把每一帧实际解码一遍，拒绝只有合法文件头的损坏图片。
	const animated = pages > 1;
	const limitInputPixels = animated ? maxMotionPixels : maxImagePixels;
	try {
		await sharp(bytes, { animated, limitInputPixels })
			.resize(1, 1, { fit: 'fill' })
			.raw()
			.toBuffer();
	} catch {
		return invalid('file', '图片损坏或无法解码');
	}
	return { mime, width, height };
}

/** 把用到的地方说给站主听，太多时只举前几处。 */
function places(uses: MediaUsage[]) {
	const names = uses.map(
		({ id, label, trashed }) => (id ? `《${label}》` : label) + (trashed ? '（在回收站里）' : ''),
	);
	return names.slice(0, 5).join('、') + (names.length > 5 ? `等 ${names.length} 处` : '');
}

/** 存进媒体库的文件名。名字里有解不出来的字节，说明整个名字的编码都不对，不用它。 */
function filename(original: string, mime: Media['mime']) {
	const leaf = basename(original.replaceAll('\\', '/')).normalize('NFKC');
	const stem =
		Array.from(
			(leaf.includes('\uFFFD') ? '' : leaf)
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
	function cleanup(id: string) {
		try {
			transaction(db, () => {
				if (!db.prepare('SELECT 1 FROM file_cleanup WHERE id=?').get(id)) return;
				rmSync(filePath(id), { force: true });
				db.prepare('DELETE FROM file_cleanup WHERE id=?').run(id);
			});
		} catch (error) {
			report(deps, error, '文件清理', '媒体');
		}
	}
	for (const { id } of db.prepare('SELECT id FROM file_cleanup').all()) cleanup(String(id));
	async function save(data: Buffer, original: string, author: string) {
		if (data.length > limit) throw new ApiError('payload_too_large', '图片超过大小限制');
		const info = await imageInfo(data);
		const sha256 = createHash('sha256').update(data).digest('hex');
		function findExisting() {
			const [existing] = store.media.list('WHERE sha256=?', sha256);
			if (!existing || (existing.width === info.width && existing.height === info.height))
				return existing;
			return store.media.update(existing.id, {
				...existing,
				width: info.width,
				height: info.height,
			});
		}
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
			const existing = transaction(db, () => {
				const duplicate = findExisting();
				if (duplicate) return duplicate;
				if (existsSync(path) || store.media.count('WHERE id=?', id))
					throw new Error('生成的媒体 ID 已存在');
				db.prepare('INSERT INTO file_cleanup VALUES(?)').run(id);
			});
			if (existing) return existing;
			try {
				const saved = transaction(db, () => {
					// 另一实例可能刚启动并已回收这个标记，此时重新登记。
					if (!db.prepare('DELETE FROM file_cleanup WHERE id=?').run(id).changes) return;
					const duplicate = findExisting();
					if (duplicate) return duplicate;
					const fd = openSync(path, 'wx');
					try {
						writeFileSync(fd, data);
					} finally {
						closeSync(fd);
					}
					activity(deps, 'media.upload', author, record.filename, id);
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
		usage(id: string) {
			store.media.get(id);
			return { items: mediaReferences(store).get(id) ?? [] };
		},
		list(q: z.output<typeof mediaListQuerySchema>) {
			const where = ["instr(lower(data->>'filename'),lower(?))>0"];
			const args = [q.q ?? ''];
			if (q.usage === 'unused') {
				where.push('id NOT IN (SELECT value FROM json_each(?))');
				args.push(JSON.stringify([...mediaReferences(store).keys()]));
			}
			const clause = `WHERE ${where.join(' AND ')}`;
			return {
				items: store.media.list(
					`${clause} ORDER BY rowid DESC LIMIT ? OFFSET ?`,
					...args,
					q.limit,
					q.offset,
				),
				total: store.media.count(clause, ...args),
			};
		},
		async upload(c: Context, author: string) {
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
			return save(data, file.name, author);
		},
		remove(id: string, { history }: MediaDeleteQuery, author: string) {
			transaction(db, () => {
				const record = store.media.get(id);
				const uses = mediaReferences(store).get(id) ?? [];
				const current = uses.filter(({ kind }) => kind !== 'revision');
				if (current.length)
					throw new ApiError('conflict', `还有地方在用这张图：${places(current)}`);
				if (uses.length && history !== 'ignore')
					throw new ApiError('conflict', `历史版本里还有这张图：${places(uses)}`);
				activity(deps, 'media.delete', author, record.filename, id);
				store.media.remove(id);
				db.prepare('INSERT INTO file_cleanup VALUES(?)').run(id);
			});
			// 元数据已提交，响应可以立即返回。进程先关闭时，标记由下次启动回收。
			setImmediate(() => {
				if (db.isOpen) cleanup(id);
			});
		},
		file(id: string, name: string, head: boolean) {
			const record = store.media.get(id);
			if (record.filename !== name) missing();
			const path = filePath(record.id);
			// 文件丢了或不完整都当作没有：前台构建遇到 404 会跳过这张图，不会整站中断。
			if (statSync(path, { throwIfNoEntry: false })?.size !== record.size) missing();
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
