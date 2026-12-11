import type { Media } from '@bakablog/contract';
import { api } from './api.ts';

/** 媒体记录的本地索引：封面、头像、短记配图只存 ID，显示缩略图时从这里查路径。 */
export const mediaIndex = $state<{ items: Media[]; loaded: boolean }>({ items: [], loaded: false });

let loading: Promise<void> | null = null;

export function loadMedia(force = false): Promise<void> {
	if (loading && !force) return loading;
	loading = (async () => {
		const items: Media[] = [];
		for (;;) {
			const page = await api.media({ limit: 100, offset: items.length });
			items.push(...page.items);
			if (page.items.length === 0 || items.length >= page.total) break;
		}
		mediaIndex.items = items;
		mediaIndex.loaded = true;
	})();
	return loading;
}

export const findMedia = (id: string) => mediaIndex.items.find((item) => item.id === id);

export async function uploadMedia(file: File): Promise<Media> {
	const media = await api.uploadMedia(file);
	if (!findMedia(media.id)) mediaIndex.items.unshift(media);
	return media;
}

export const imageTypes = 'image/png,image/jpeg,image/webp,image/avif,image/gif';
