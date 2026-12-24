<script lang="ts">
import type { Snippet } from 'svelte';

/**
 * 空状态：说明这里将来会有什么，再给一个开始的动作。
 * 表格里、面板里地方小的时候用 compact，留白少一些。
 * 筛选没有结果与真的什么都没有是两回事，前者的文案要提示换个条件。
 */
let {
	title,
	description,
	compact = false,
	actions,
}: {
	title: string;
	description?: string | undefined;
	compact?: boolean | undefined;
	actions?: Snippet | undefined;
} = $props();
</script>

<div class={['empty enter', compact && 'compact']}>
	<p class="title">{title}</p>
	{#if description}<p class="desc">{description}</p>{/if}
	{#if actions}<div class="actions">{@render actions()}</div>{/if}
</div>

<style>
	.empty {
		display: grid;
		justify-items: center;
		gap: 0.4rem;
		padding: var(--s-7) var(--s-5);
		text-align: center;
	}
	.compact {
		padding: var(--s-6) var(--s-4);
	}
	.title {
		font-family: var(--f-black);
		font-weight: 900;
		font-size: var(--fs-2);
	}
	.compact .title {
		font-size: var(--fs-0);
	}
	.desc {
		max-inline-size: 28em;
		color: var(--ink-soft);
		font-family: var(--f-serif);
		font-weight: 400;
		font-size: var(--fs--1);
		line-height: 1.7;
		text-wrap: balance;
	}
	.actions {
		display: flex;
		flex-wrap: wrap;
		justify-content: center;
		gap: var(--s-2);
		margin-block-start: var(--s-3);
	}
</style>
