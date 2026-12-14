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
let loaded = false;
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
		if (!byId.has(media.id)) items = [media, ...items];
	},
	async upload(file: File) {
		const media = await api.mediaUpload(file);
		mediaIndex.add(media);
		return { path: media.path, alt: file.name.replace(/\.[^.]+$/, '') };
	},
	/** 每次进入页面读一次；已读过时在后台静默刷新，不让缩略图闪回占位。 */
	load() {
		const first = !loaded;
		loaded = true;
		return task
			.latest(readAll, (all) => {
				items = all;
				ready = true;
			})
			.then((ok) => {
				if (!ok && first) loaded = false;
				return ok;
			});
	},
};
