<script lang="ts">
import type { Task } from '../lib/state.svelte.ts';
import Feedback from './Feedback.svelte';

let {
	list,
	go = (page) => list.go(page),
}: {
	list: Task & { page: number; pages: number; total: number; go(page: number): Promise<boolean> };
	go?: (page: number) => Promise<boolean>;
} = $props();
</script>

<Feedback task={list} />
<button type="button" disabled={list.busy || list.page <= 1} onclick={() => go(list.page - 1)}>上一页</button>
{list.page} / {list.pages}，共 {list.total} 条
<button type="button" disabled={list.busy || list.page >= list.pages} onclick={() => go(list.page + 1)}>下一页</button>
