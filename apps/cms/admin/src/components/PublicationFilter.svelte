<script lang="ts">
import { type PublishStatus, publishStatusSchema } from '@bakablog/contract';
import type { Task } from '../lib/state.svelte.ts';
import Pager from './Pager.svelte';

let {
	list,
}: {
	list: Task & {
		filters: { status?: PublishStatus | undefined };
		apply(): Promise<boolean>;
		page: number;
		pages: number;
		total: number;
		go(page: number): Promise<boolean>;
	};
} = $props();
</script>

<label>状态<select name="status" bind:value={list.filters.status}>
	<option value={undefined}>全部</option>
	{#each publishStatusSchema.options as status}<option>{status}</option>{/each}
</select></label>
<button onclick={() => list.apply()}>筛选</button>
<Pager {list} />
