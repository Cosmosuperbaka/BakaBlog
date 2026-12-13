import { type PostForm, postFormSchema, postVersionSchema } from '@bakablog/contract';
import { z } from 'zod';

const backupSchema = z.strictObject({ version: postVersionSchema, form: postFormSchema });
export type PostBackup = z.infer<typeof backupSchema>;

export function postBackup(id: string, warn: (message: string | null) => void) {
	const key = `bakablog:published:${id}`;
	// 同源标签页共享存储。清理或替换前，先确认仍是本页读到或写下的那一份。
	let known: string | null = null;
	function replace(value: string | null) {
		try {
			if (localStorage.getItem(key) !== known) {
				warn('另一标签页更改了本地备份，已暂停本页备份。请先保留当前修改。');
				return;
			}
			if (value === null) localStorage.removeItem(key);
			else localStorage.setItem(key, value);
			known = value;
			warn(null);
		} catch {
			warn(
				value === null
					? '无法清除本地备份。'
					: '无法写入本地备份，请检查浏览器存储权限和剩余空间。',
			);
		}
	}
	return {
		read(): PostBackup | null {
			try {
				known = localStorage.getItem(key);
			} catch {
				warn('无法读取本地备份，请检查浏览器存储权限。');
				return null;
			}
			if (known === null) return null;
			try {
				return backupSchema.parse(JSON.parse(known));
			} catch {
				replace(null);
				warn(known === null ? '本地备份已损坏，已丢弃。' : '本地备份已损坏，无法清除，已忽略。');
				return null;
			}
		},
		write(version: number, form: PostForm) {
			const result = backupSchema.safeParse({ version, form });
			if (!result.success) {
				warn('表单未通过校验，本次修改未写入本地备份。');
				return;
			}
			replace(JSON.stringify(result.data));
		},
		clear() {
			if (known !== null) replace(null);
		},
	};
}
