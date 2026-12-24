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
import {
	type About,
	MISSING_MEDIA_HEADER,
	mediaSchema,
	type Post,
	postSchema,
	routes,
} from '@bakablog/contract';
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

/** 固定一个媒体文件。文件丢了，或者大小与记录对不上，就给 false：缺一张图不该让整份备份下不了。 */
function pinMedia(source: string, path: string, size: number) {
	try {
		linkSync(source, path);
	} catch (error) {
		const code = error instanceof Error && 'code' in error ? String(error.code) : '';
		if (code === 'ENOENT') return false;
		if (!['ENOTSUP', 'EPERM', 'EXDEV', 'EMLINK', 'ENOSYS'].includes(code)) throw error;
		copyFileSync(source, path, constants.COPYFILE_FICLONE);
	}
	return statSync(path).size === size;
}

const visitColumns = [
	...['time', 'day', 'hour', 'page', 'post_id', 'path', 'source', 'link'],
	...['device', 'browser', 'system', 'seconds', 'depth'],
];
/** 访问记录逐行写成表格，攒够一块再落盘。不带访客编号：它只用来当天去重。 */
function writeVisits(db: DatabaseSync, path: string) {
	const fd = openSync(path, 'wx');
	try {
		// 开头的标记让 Excel 认出这是 UTF-8，中文才不会乱码。
		let text = `\uFEFF${visitColumns}\n`;
		for (const row of db
			.prepare(`SELECT visit_pages.*,visit_referrers.*,visit_clients.*,hour,seconds,depth,
				strftime('%Y-%m-%dT%H:%M:%SZ',at/1000,'unixepoch') AS time,
				date(day*86400,'unixepoch') AS day
				FROM visits JOIN visit_pages ON visit_pages.id=visits.page
				JOIN visit_referrers ON visit_referrers.id=referrer
				JOIN visit_clients ON visit_clients.id=client ORDER BY visits.rowid`)
			.iterate()) {
			const cells = visitColumns.map((name) => {
				// 来源与地址是外人写的。等号之类开头的字，表格软件会当成公式算，前面垫一个撇号。
				const cell = String(row[name] ?? '').replace(/^[=+\-@\t\r]/, "'$&");
				return /[",\r\n]/.test(cell) ? `"${cell.replaceAll('"', '""')}"` : cell;
			});
			text += `${cells}\n`;
			if (text.length < 65_536) continue;
			writeFileSync(fd, text);
			text = '';
		}
		writeFileSync(fd, text);
	} finally {
		closeSync(fd);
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
	const missing: string[] = [];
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
				let serial = 0;
				for (const table of ['posts', 'revisions', 'comments', 'friends', 'media'] as const) {
					writeFileSync(fd, `,"${table}":[`);
					let first = true;
					for (const row of deps.db.prepare(`SELECT data FROM ${table} ORDER BY rowid`).iterate()) {
						const json = String(row.data);
						writeFileSync(fd, (first ? '' : ',') + json);
						first = false;
						const path = join(dir, String(serial++));
						if (table === 'posts') {
							const item = postSchema.parse(JSON.parse(json));
							const text = markdown(item);
							writeFileSync(path, text);
							files.push({ name: `${table}/${item.slug}.md`, path, size: Buffer.byteLength(text) });
						} else if (table === 'media') {
							const item = mediaSchema.parse(JSON.parse(json));
							// 媒体内容不可变；在事务内固定文件，允许下载期间继续编辑和删除。
							const name = `media/${item.id}/${item.filename}`;
							if (pinMedia(join(deps.mediaDir, item.id), path, item.size))
								files.push({ name, path, size: item.size });
							else missing.push(name);
						}
					}
					writeFileSync(fd, ']');
				}
				writeFileSync(fd, '}');
			} finally {
				closeSync(fd);
			}
			const visits = join(dir, 'visits');
			writeVisits(deps.db, visits);
			files.push({ name: 'visits.csv', path: visits, size: statSync(visits).size });
			files.unshift({ name: 'content.json', path: content, size: statSync(content).size });
			if (missing.length) {
				const path = join(dir, 'missing.txt');
				const text = [
					'下面的媒体文件在服务器上找不到或不完整，没有打进这份备份：',
					'',
					...missing,
					'',
				];
				writeFileSync(path, text.join('\n'));
				files.push({ name: 'missing.txt', path, size: statSync(path).size });
			}
			activity(deps, 'backup.download', author);
		});
		if (missing.length)
			(deps.logger ?? console).error({
				method: 'GET',
				path: routes.backupDownload.path,
				cause: `${missing.length} 个媒体文件找不到或不完整`,
				location: missing.slice(0, 5).join('、'),
			});
		const archive = zip(files, time);
		let cancelled = false;
		const body = new ReadableStream<Uint8Array>({
			async pull(controller) {
				try {
					const part = await archive.next();
					// 等数据的时候下载被取消了，流已经关上，不能再往里放。
					if (cancelled) return;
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
				cancelled = true;
				try {
					await archive.return(undefined);
				} catch (error) {
					report(deps, error, 'GET', routes.backupDownload.path);
				} finally {
					clean();
				}
			},
		});
		return new Response(body, {
			headers: { ...headers, [MISSING_MEDIA_HEADER]: String(missing.length) },
		});
	} catch (error) {
		clean();
		throw error;
	}
}
