import type { Media } from '@bakablog/contract';
import { api } from './app.ts';
import { Task } from './state.svelte.ts';

/**
 * 缩略图、封面、预览里的图片尺寸都要按媒体 ID 或路径找图：整个后台共用这一份读到的媒体列表，
 * 进入需要它的页面时读一次；已读过时在后台静默刷新，上传或选图后用 add 就地补进去。
 */
const task = new Task();
let items = $state.raw<Media[]>([]);
let byId = $derived(new Map(items.map((media) => [media.id, media])));
let loading: Promise<boolean> | null = null;
const addedDuringLoad = new Set<string>();
let ready = $state(false);

async function readAll() {
	const all: Media[] = [];
	for (let offset = 0; ; offset += 100) {
		const page = await api.mediaList({ limit: 100, offset });
		all.push(...page.items);
		if (all.length >= page.total || page.items.length === 0) break;
	}
	return all;
}

export const mediaIndex = {
	task,
	get items() {
		return items;
	},
	/** 至少成功读过一次。 */
	get ready() {
		return ready;
	},
	find: (id: string) => byId.get(id),
	add(media: Media) {
		if (byId.has(media.id)) return;
		if (loading) addedDuringLoad.add(media.id);
		items = [media, ...items];
	},
	async upload(file: File) {
		const media = await api.mediaUpload(file);
		mediaIndex.add(media);
		return { path: media.path, alt: file.name.replace(/\.[^.]+$/, '') };
	},
	/** 正文和封面同时挂载时共用一次读取，结束后再次进入页面仍可刷新。 */
	load() {
		loading ??= task
			.latest(readAll, (all) => {
				// 分页期间补入的图片可能没出现在结果里，同一张图以服务端为准。
				if (addedDuringLoad.size) {
					for (const item of all) addedDuringLoad.delete(item.id);
					all.unshift(...items.filter((item) => addedDuringLoad.has(item.id)));
				}
				items = all;
				ready = true;
			})
			.finally(() => {
				addedDuringLoad.clear();
				loading = null;
			});
		return loading;
	},
};
