import type { Media } from '@bakablog/contract';
import { api } from '../../lib/app.ts';
import { Task } from '../../lib/state.svelte.ts';

/**
 * 内容表单里的缩略图与选图都要按媒体 ID 找文件路径：整个后台共用一份读到的媒体列表，
 * 进入需要它的页面时读一次，上传、删除之后由媒体库页自己刷新，这里在下次进入时重读。
 */
const task = new Task();
let items = $state.raw<Media[]>([]);
let loaded = false;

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
	find: (id: string) => items.find((media) => media.id === id),
	/** 每次进入页面读一次；已读过时在后台静默刷新，不让缩略图闪回占位。 */
	load() {
		const first = !loaded;
		loaded = true;
		return task
			.latest(readAll, (all) => {
				items = all;
			})
			.then((ok) => {
				if (!ok && first) loaded = false;
				return ok;
			});
	},
};
