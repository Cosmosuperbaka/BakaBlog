<script lang="ts">
import type { Task } from '../lib/state.svelte.ts';
import Feedback from './Feedback.svelte';
import Pagination from './ui/Pagination.svelte';

/** 接 PagedList 的分页。go 默认翻 list 本身；留言这类要顺带清空选择的模型传自己的 go。 */
let {
	list,
	go = (page) => list.go(page),
}: {
	list: Task & { page: number; pages: number; total: number; go(page: number): Promise<boolean> };
	go?: (page: number) => Promise<boolean>;
} = $props();
</script>

<div class="pager">
	<Feedback task={list} quiet retry={() => go(list.page)} />
	<Pagination page={list.page} pages={list.pages} total={list.total} busy={list.busy} onchange={(page) => void go(page)} />
</div>

<style>
	.pager {
		display: grid;
		gap: var(--s-2);
	}
</style>
