import { vi } from 'vitest';

export function memoryStorage() {
	const data = new Map<string, string>();
	const storage = {
		get length() {
			return data.size;
		},
		key: (index: number) => [...data.keys()][index] ?? null,
		getItem: (key: string) => data.get(key) ?? null,
		setItem: vi.fn((key: string, value: string) => {
			data.set(key, value);
		}),
		removeItem: vi.fn((key: string) => {
			data.delete(key);
		}),
	};
	return { data, storage };
}

export function localBackups() {
	const { data, storage } = memoryStorage();
	vi.stubGlobal('localStorage', storage);
	function onlyKey() {
		const [key] = data.keys();
		if (!key || data.size !== 1) throw new Error('应当恰有一份本地备份');
		return key;
	}
	return { data, storage, onlyKey, onlyBackup: () => JSON.parse(data.get(onlyKey()) ?? '') };
}
