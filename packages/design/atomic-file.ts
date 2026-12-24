import { randomUUID } from 'node:crypto';
import { rename, rm } from 'node:fs/promises';
import { setTimeout as sleep } from 'node:timers/promises';

/** 目标正被另一个进程读着或换着时，Windows 用这几种错误拒绝改名。 */
const busy = new Set(['EPERM', 'EACCES', 'EBUSY']);

/**
 * 同目录内一次改名发布，失败只清理本次调用创建的文件。
 * 前台与管理界面会同时构建、共用缓存，刚写好的文件也可能正被杀毒软件扫着：目标被占着就隔一小会儿
 * 再试，一秒多还不行才报错。
 */
export async function atomicFile(
	path: string,
	write: (temporary: string) => Promise<unknown>,
	{ replace = rename, wait = sleep as (ms: number) => Promise<unknown> } = {},
) {
	const temporary = `${path}.${randomUUID()}.tmp`;
	try {
		await write(temporary);
		for (let delay = 20; ; delay *= 2) {
			try {
				await replace(temporary, path);
				return;
			} catch (error) {
				if (delay > 640 || !busy.has(String((error as NodeJS.ErrnoException)?.code))) throw error;
			}
			await wait(delay);
		}
	} finally {
		await rm(temporary, { force: true });
	}
}
