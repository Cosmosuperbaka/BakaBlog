import {
	contentVersionSchema,
	type PostForm,
	postFormSchema,
	timestampSchema,
} from '@bakablog/contract';
import { z } from 'zod';

const backupSchema = z.strictObject({
	version: contentVersionSchema,
	savedAt: timestampSchema,
	base: postFormSchema,
	form: postFormSchema,
});
export type PostBackup = z.infer<typeof backupSchema> & { key: string; raw: string };

export function postBackup(id: string, warn: (message: string | null) => void) {
	const legacy = `bakablog:published:${id}`;
	const prefix = `bakablog:published:${encodeURIComponent(id)}:`;
	const key = prefix + crypto.getRandomValues(new Uint32Array(4)).join('-');
	let known: string | null = null;
	function matches(target: string, expected: string | null) {
		try {
			if (localStorage.getItem(target) === expected) return true;
			warn('另一标签页已更改或删除这份本地备份，请先保留当前修改。');
		} catch {
			warn('无法读取本地备份，请检查浏览器存储权限。');
		}
		return false;
	}
	function replace(value: string | null) {
		if (!matches(key, known)) return false;
		try {
			if (value === null) localStorage.removeItem(key);
			else localStorage.setItem(key, value);
			known = value;
			warn(null);
			return true;
		} catch {
			warn(
				value === null
					? '无法清除本地备份。'
					: '无法写入本地备份，请检查浏览器存储权限和剩余空间。',
			);
			return false;
		}
	}
	function discard({ key: target, raw }: Pick<PostBackup, 'key' | 'raw'>) {
		if (!matches(target, raw)) return false;
		try {
			localStorage.removeItem(target);
			return true;
		} catch {
			warn('无法清除本地备份。');
			return false;
		}
	}
	return {
		observe({ key: target, newValue, storageArea }: StorageEvent) {
			if (target !== null && !target.startsWith(prefix)) return false;
			if (storageArea && storageArea !== localStorage) return false;
			// 本页副本被明确丢弃后，允许接下来的输入重新备份，写前仍要确认键为空。
			if (newValue === null && (target === key || target === null)) known = null;
			return true;
		},
		read() {
			const backups: PostBackup[] = [];
			try {
				localStorage.removeItem(legacy);
				// 先收集键，避免丢弃损坏的备份时跳过下一个条目。
				const candidates: string[] = [];
				for (let i = 0; i < localStorage.length; i++) {
					const name = localStorage.key(i);
					if (name?.startsWith(prefix) && name !== key) candidates.push(name);
				}
				for (const name of candidates) {
					const raw = localStorage.getItem(name);
					if (raw === null) continue;
					try {
						backups.push({ key: name, raw, ...backupSchema.parse(JSON.parse(raw)) });
					} catch {
						if (discard({ key: name, raw })) warn('本地备份已损坏，已丢弃。');
					}
				}
			} catch {
				warn('无法读取本地备份，请检查浏览器存储权限。');
			}
			return backups.sort((a, b) => b.savedAt.localeCompare(a.savedAt));
		},
		unchanged(backup: PostBackup) {
			return matches(backup.key, backup.raw);
		},
		discard,
		write(version: number, base: PostForm, form: PostForm) {
			const result = backupSchema.safeParse({
				version,
				savedAt: new Date().toISOString(),
				base,
				form,
			});
			if (!result.success) {
				warn('表单未通过校验，本次修改未写入本地备份。');
				return false;
			}
			return replace(JSON.stringify(result.data));
		},
		clear() {
			return known === null || replace(null);
		},
	};
}
