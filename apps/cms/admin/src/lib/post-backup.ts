import { contentVersionSchema, type PostForm, timestampSchema } from '@bakablog/contract';
import { z } from 'zod';

/**
 * 备份照存写到一半的样子，只认字段与类型。
 * 没写标题、地址格式不对时服务端不收，恰恰是这些时候最需要在本机留底。
 */
const formSchema = z.strictObject({
	commentsEnabled: z.boolean(),
	slug: z.string(),
	title: z.string(),
	summary: z.string(),
	category: z.string(),
	tags: z.array(z.string()),
	cover: z.strictObject({ mediaId: z.string(), alt: z.string() }).nullable(),
	body: z.string(),
	canonicalUrl: z.string().nullable(),
}) satisfies z.ZodType<PostForm>;

const backupSchema = z.strictObject({
	/** 改动所依据的写入序号；还没在服务端建过的新文章没有。 */
	version: contentVersionSchema.nullable(),
	savedAt: timestampSchema,
	base: formSchema,
	form: formSchema,
});
export type PostBackup = z.infer<typeof backupSchema> & { key: string; raw: string };

export function postBackup(id: string, warn: (message: string | null) => void) {
	const prefix = `bakablog:backup:${encodeURIComponent(id)}:`;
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
		write(version: number | null, base: PostForm, form: PostForm) {
			return replace(JSON.stringify({ version, savedAt: new Date().toISOString(), base, form }));
		},
		clear() {
			return known === null || replace(null);
		},
	};
}
