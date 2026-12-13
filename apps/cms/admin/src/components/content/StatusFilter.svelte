<script lang="ts">
import { type PublishStatus, publishStatusSchema } from '@bakablog/contract';
import type { Task } from '../../lib/state.svelte.ts';
import { statusLabel } from '../status.ts';
import Segmented from '../ui/Segmented.svelte';

/** 短记、相册列表的状态筛选：选中即筛，分页回到第一页。 */
let {
	list,
}: {
	list: Task & { filters: { status?: PublishStatus | undefined }; apply(): Promise<boolean> };
} = $props();

const options = [
	{ value: undefined, label: '全部' },
	...publishStatusSchema.options.map((status) => ({ value: status, label: statusLabel[status] })),
];
</script>

<Segmented label="按状态筛选" size="sm" name="status" {options} bind:value={list.filters.status} onchange={() => void list.apply()} />
