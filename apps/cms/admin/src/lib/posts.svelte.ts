import type { Client } from './api.ts';
import type { Overview } from './operations.svelte.ts';
import { PagedList, Task } from './state.svelte.ts';

export function posts(api: Client, trash: boolean, summary: Overview) {
	const list = new PagedList(trash ? api.trashPostList : api.postList);
	const action = new Task();
	function mutate(operation: (id: string) => Promise<unknown>, id: string) {
		return action.run(async () => {
			await operation(id);
			// 页签与侧栏上的篇数随之变化。
			await Promise.all([list.load(), summary.load()]);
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
