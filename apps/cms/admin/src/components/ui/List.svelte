<script lang="ts">
import type { Snippet } from 'svelte';

/**
 * 列表：比表格松一些、每行可以有两行字的场合（文章、留言、操作记录）。
 * 里面放 ListRow。busy 与 Table 一样：旧数据淡一点，版面不动。
 */
let {
	label,
	busy = false,
	children,
}: { label: string; busy?: boolean; children: Snippet } = $props();
</script>

<ul class={['list', busy && 'busy']} aria-label={label} aria-busy={busy || undefined}>
	{@render children()}
</ul>

<style>
	.list {
		margin: 0;
		padding: 0;
		list-style: none;
		transition: opacity var(--t-2) var(--ease-rise);
	}
	.busy {
		opacity: 0.55;
	}
</style>
