<script lang="ts">
import type { Snippet } from 'svelte';

/**
 * 空状态：说明这里将来会有什么，再给一个开始的动作。
 * 默认配一柄还没题字的团扇；表格里、面板里地方小的时候用 compact，只留文字。
 * 筛选没有结果与真的什么都没有是两回事，前者的文案要提示换个条件。
 */
let {
	title,
	description,
	compact = false,
	/** 扇面上的一个字，例如栏目或当月的花；不给就是空扇。 */
	glyph,
	actions,
}: {
	title: string;
	description?: string | undefined;
	compact?: boolean | undefined;
	glyph?: string | undefined;
	actions?: Snippet | undefined;
} = $props();
</script>

<div class={['empty', compact && 'compact']}>
	{#if !compact}
		<div class="pt-fan fan" aria-hidden="true">
			<div class="pt-fan__face">{#if glyph}<span class="glyph">{glyph}</span>{/if}</div>
		</div>
	{/if}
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
	.fan {
		--pt-fan-size: 4.5rem;
		margin-block-end: var(--s-3);
	}
	.glyph {
		color: var(--leaf-deep);
		font-family: var(--f-kai);
		font-size: 1.6rem;
		line-height: 1;
	}
	.title {
		font-family: var(--f-display);
		font-size: var(--fs-1);
		letter-spacing: 0.1em;
	}
	.compact .title {
		font-size: var(--fs-ui);
	}
	.desc {
		max-inline-size: 28em;
		color: var(--ink-soft);
		font-family: var(--f-kai);
		font-weight: var(--w-kai);
		font-size: var(--fs--1);
		line-height: 1.7;
	}
	.actions {
		display: flex;
		flex-wrap: wrap;
		justify-content: center;
		gap: var(--s-2);
		margin-block-start: var(--s-3);
	}
</style>
