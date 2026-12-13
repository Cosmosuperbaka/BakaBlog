import type { Client } from './api.ts';
import { PagedList, Task } from './state.svelte.ts';

export function posts(api: Client, trash = false) {
	const list = new PagedList(trash ? api.trashPostList : api.postList);
	const action = new Task();
	function mutate(operation: (id: string) => Promise<unknown>, id: string) {
		return action.run(async () => {
			await operation(id);
			await list.load();
		});
	}
	return {
		list,
		action,
		remove: (id: string) => mutate(api.postDelete, id),
		restore: (id: string) => mutate(api.trashPostRestore, id),
		purge: (id: string) => mutate(api.trashPostPurge, id),
	};
}
