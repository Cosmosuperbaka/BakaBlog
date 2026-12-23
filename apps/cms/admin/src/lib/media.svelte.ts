import type { Media, MediaDeleteQuery, MediaUsage } from '@bakablog/contract';
import { ApiError, type Client } from './api.ts';
import { PagedList, Task } from './state.svelte.ts';

export class Upload {
	readonly file: File;
	readonly controller = new AbortController();
	status = $state<'queued' | 'uploading' | 'done' | 'cancelled' | 'failed'>('queued');
	progress = $state(0);
	media = $state.raw<Media | null>(null);
	error = $state.raw<ApiError | null>(null);
	constructor(file: File) {
		this.file = file;
	}
	cancel() {
		if (this.status !== 'queued' && this.status !== 'uploading') return;
		this.status = 'cancelled';
		this.controller.abort();
	}
}

export function uploadQueue(upload: Client['mediaUpload'], refresh: () => void) {
	let items = $state<Upload[]>([]);
	let running: Promise<void> | null = null;
	async function drain() {
		for (;;) {
			const item = items.find((entry) => entry.status === 'queued');
			if (!item) break;
			item.status = 'uploading';
			const { signal } = item.controller;
			try {
				const media = await upload(item.file, {
					signal,
					progress: (value) => {
						if (!signal.aborted) item.progress = value;
					},
				});
				if (signal.aborted) continue;
				item.media = media;
				item.status = 'done';
				item.progress = 1;
				refresh();
			} catch (error) {
				if (signal.aborted) continue;
				item.status = 'failed';
				item.error = error instanceof ApiError ? error : new ApiError(0, 'network', '上传失败');
			}
		}
		running = null;
	}
	return {
		get items() {
			return items;
		},
		enqueue(files: Iterable<File>) {
			const added = Array.from(files, (file) => new Upload(file));
			if (added.length === 0) return;
			items.push(...added);
			running ??= drain();
			return running;
		},
		clear() {
			items = items.filter((item) => item.status === 'uploading' || item.status === 'queued');
		},
		dispose() {
			for (const item of items) item.cancel();
		},
	};
}

export function mediaLibrary(api: Client) {
	const list = new PagedList(api.mediaList);
	const usage = new Task();
	const action = new Task();
	const queue = uploadQueue(api.mediaUpload, () => {
		void list.load(0);
	});
	let selected = $state<string | null>(null);
	/** 选中的这张用在哪些地方；还没查到是 null。 */
	let references = $state.raw<MediaUsage[] | null>(null);
	/** 重查同一张时，先留着上次查到的。 */
	function inspect(id: string) {
		if (selected !== id) references = null;
		selected = id;
		return usage.latest(
			() => api.mediaUsage(id),
			({ items }) => {
				references = items;
			},
		);
	}
	return {
		list,
		usage,
		action,
		queue,
		inspect,
		get selected() {
			return selected;
		},
		get references() {
			return references;
		},
		remove: (id: string, query?: MediaDeleteQuery) =>
			action.run(async () => {
				try {
					await api.mediaDelete(id, query);
				} catch (error) {
					if (error instanceof ApiError && error.code === 'conflict') await inspect(id);
					throw error;
				}
				if (selected === id) selected = null;
				await list.load();
			}),
	};
}
