<script lang="ts">
import { type PublishStatus, publishStatusSchema } from '@bakablog/contract';
import type { Task } from '../lib/state.svelte.ts';
import Pager from './Pager.svelte';
import { statusLabel } from './status.ts';
import Segmented from './ui/Segmented.svelte';

/** 短记、相册列表的状态筛选：选中即筛，分页沿用筛选条件。 */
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

const options = [
	{ value: undefined, label: '全部' },
	...publishStatusSchema.options.map((status) => ({ value: status, label: statusLabel[status] })),
];
</script>

<div class="filter">
	<Segmented
		label="按状态筛选"
		name="status"
		{options}
		bind:value={list.filters.status}
		onchange={() => void list.apply()}
	/>
	<Pager {list} />
</div>

<style>
	.filter {
		display: grid;
		gap: var(--s-3);
		justify-items: start;
	}
	.filter > :global(:last-child) {
		justify-self: stretch;
	}
</style>
