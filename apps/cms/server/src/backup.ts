import {
	closeSync,
	constants,
	copyFileSync,
	linkSync,
	mkdtempSync,
	openSync,
	readdirSync,
	rmSync,
	statSync,
	writeFileSync,
} from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { type About, mediaSchema, type Post, postSchema, routes } from '@bakablog/contract';
import { activity } from './activity.ts';
import { type Documents, transaction } from './db.ts';
import type { Dependencies } from './deps.ts';
import { report } from './errors.ts';
import { type ArchiveFile, zip } from './zip.ts';

function markdown({ body, ...metadata }: Post | About) {
	// JSON 标量和流式集合都是合法的 YAML，可无损保留换行、引号与数组。
	return [
		'---',
		...Object.entries(metadata).map(([key, value]) => `${key}: ${JSON.stringify(value)}`),
		'---',
		'',
		body,
	].join('\n');
}

// 暂存目录和锁的创建由主库写事务串行化。另一服务实例启动时只能回收已释放的锁。
function lockDirectory(dir: string) {
	const lock = new DatabaseSync(join(dir, 'lock.sqlite'), { timeout: 0 });
	try {
		lock.exec('BEGIN EXCLUSIVE');
		return lock;
	} catch (error) {
		lock.close();
		throw error;
	}
}

function removeDirectory(deps: Dependencies, dir: string) {
	try {
		rmSync(dir, { recursive: true, force: true });
	} catch (error) {
		report(deps, error, '备份清理', '暂存目录');
	}
}

export function cleanupBackups(deps: Dependencies) {
	transaction(deps.db, () => {
		for (const entry of readdirSync(deps.mediaDir, { withFileTypes: true })) {
			if (!entry.isDirectory() || !/^\.backup-[a-zA-Z0-9]{6}$/.test(entry.name)) continue;
			const dir = join(deps.mediaDir, entry.name);
			try {
				lockDirectory(dir).close();
			} catch (error) {
				if (error instanceof Error && 'errcode' in error && error.errcode === 5) continue;
				report(deps, error, '备份清理', '暂存目录');
				continue;
			}
			removeDirectory(deps, dir);
		}
	});
}

function pinMedia(source: string, path: string) {
	try {
		linkSync(source, path);
	} catch (error) {
		if (
			!(
				error instanceof Error &&
				'code' in error &&
				['ENOTSUP', 'EPERM', 'EXDEV', 'EMLINK', 'ENOSYS'].includes(String(error.code))
			)
		)
			throw error;
		copyFileSync(source, path, constants.COPYFILE_FICLONE);
	}
}

export function backupDownload(
	deps: Dependencies,
	store: Documents,
	author: string,
	head: boolean,
) {
	const time = deps.now();
	const stamp = time
		.toISOString()
		.slice(0, 19)
		.replaceAll('-', '')
		.replaceAll(':', '')
		.replace('T', '-');
	const headers = {
		'Content-Type': 'application/zip',
		'Content-Disposition': `attachment; filename="bakablog-backup-${stamp}.zip"`,
		'Cache-Control': 'no-store',
	};
	if (head) return new Response(null, { headers });
	const files: ArchiveFile[] = [];
	let dir: string | undefined;
	let lock: DatabaseSync | undefined;
	const clean = () => {
		if (dir === undefined) return;
		try {
			lock?.close();
			removeDirectory(deps, dir);
		} catch (error) {
			report(deps, error, '备份清理', '暂存目录');
		}
		dir = undefined;
	};
	try {
		transaction(deps.db, () => {
			dir = mkdtempSync(join(deps.mediaDir, '.backup-'));
			lock = lockDirectory(dir);
			const content = join(dir, 'content');
			const fd = openSync(content, 'wx');
			try {
				writeFileSync(
					fd,
					`{"site":${JSON.stringify(store.settings.get('site'))},"conventions":${JSON.stringify(store.guide.get('guide').conventions)}`,
				);
				const about = store.about.get('about');
				writeFileSync(fd, `,"about":${JSON.stringify(about)}`);
				const aboutPath = join(dir, 'about.md');
				const aboutText = markdown(about);
				writeFileSync(aboutPath, aboutText);
				files.push({ name: 'about.md', path: aboutPath, size: Buffer.byteLength(aboutText) });
				for (const table of ['posts', 'revisions', 'comments', 'friends', 'media'] as const) {
					writeFileSync(fd, `,"${table}":[`);
					let first = true;
					for (const row of deps.db.prepare(`SELECT data FROM ${table} ORDER BY rowid`).iterate()) {
						const json = String(row.data);
						writeFileSync(fd, (first ? '' : ',') + json);
						first = false;
						const path = join(dir, String(files.length));
						if (table === 'posts') {
							const item = postSchema.parse(JSON.parse(json));
							const text = markdown(item);
							writeFileSync(path, text);
							files.push({ name: `${table}/${item.slug}.md`, path, size: Buffer.byteLength(text) });
						} else if (table === 'media') {
							const item = mediaSchema.parse(JSON.parse(json));
							// 媒体内容不可变；在事务内固定文件，允许下载期间继续编辑和删除。
							pinMedia(join(deps.mediaDir, item.id), path);
							files.push({ name: `media/${item.id}/${item.filename}`, path, size: item.size });
						}
					}
					writeFileSync(fd, ']');
				}
				writeFileSync(fd, '}');
			} finally {
				closeSync(fd);
			}
			files.unshift({ name: 'content.json', path: content, size: statSync(content).size });
			activity(deps, 'backup.download', author);
		});
		const archive = zip(files, time);
		const body = new ReadableStream<Uint8Array>({
			async pull(controller) {
				try {
					const part = await archive.next();
					if (part.done) {
						clean();
						controller.close();
					} else controller.enqueue(part.value);
				} catch (error) {
					report(deps, error, 'GET', routes.backupDownload.path);
					clean();
					const aborted = new Error('备份传输中断');
					aborted.stack = aborted.message;
					controller.error(Object.assign(aborted, { code: 'ERR_STREAM_PREMATURE_CLOSE' }));
				}
			},
			async cancel() {
				try {
					await archive.return(undefined);
				} catch (error) {
					report(deps, error, 'GET', routes.backupDownload.path);
				} finally {
					clean();
				}
			},
		});
		return new Response(body, { headers });
	} catch (error) {
		clean();
		throw error;
	}
}
