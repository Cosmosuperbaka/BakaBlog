import { mkdtemp, readdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, onTestFinished, test, vi } from 'vitest';
import { atomicFile } from './atomic-file.ts';

test('目标被别的进程占着时隔一会儿再改名，别的错误马上抛出', async () => {
	const dir = await mkdtemp(join(tmpdir(), 'baka-atomic-'));
	onTestFinished(() => rm(dir, { recursive: true, force: true }));
	const path = join(dir, 'font');
	const write = (temporary: string) => writeFile(temporary, '新');
	const wait = vi.fn(async () => {});
	const refused = (code: string) => Object.assign(new Error(code), { code });
	const replace = vi
		.fn(rename)
		.mockRejectedValueOnce(refused('EPERM'))
		.mockRejectedValueOnce(refused('EBUSY'));
	await atomicFile(path, write, { replace, wait });
	expect(await readFile(path, 'utf8')).toBe('新');
	expect(wait.mock.calls).toEqual([[20], [40]]);
	replace.mockReset().mockRejectedValue(refused('EPERM'));
	await expect(atomicFile(path, write, { replace, wait })).rejects.toThrow('EPERM');
	expect(replace).toHaveBeenCalledTimes(7);
	replace.mockReset().mockRejectedValue(refused('ENOSPC'));
	await expect(atomicFile(path, write, { replace, wait })).rejects.toThrow('ENOSPC');
	expect(replace).toHaveBeenCalledTimes(1);
	expect(await readdir(dir)).toEqual(['font']);
});
