import { vi } from 'vitest';

export function localBackups() {
	const data = new Map<string, string>();
	const storage = {
		getItem: (key: string) => data.get(key) ?? null,
		setItem: vi.fn((key: string, value: string) => {
			data.set(key, value);
		}),
		removeItem: vi.fn((key: string) => {
			data.delete(key);
		}),
	};
	vi.stubGlobal('localStorage', storage);
	return { data, storage };
}
