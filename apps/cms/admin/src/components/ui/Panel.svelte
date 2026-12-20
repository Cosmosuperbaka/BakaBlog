<script lang="ts">
import type { Snippet } from 'svelte';

/**
 * 工作区里的一张纸：题目、说明、右上角的操作，下面是内容，最底下可以有一栏页脚。
 * 表单区块用 FormSection，它在 Panel 外面再套上禁用与分组语义。
 */
let {
	title,
	description,
	/** 题目的层级；页面标题是 h1，面板一般是 h2。 */
	level = 2,
	actions,
	footer,
	/** flush：内容贴边，用于表格与列表。 */
	flush = false,
	headingId,
	children,
	class: extra = '',
}: {
	title?: string | undefined;
	description?: string | undefined;
	level?: 2 | 3 | undefined;
	actions?: Snippet | undefined;
	footer?: Snippet | undefined;
	flush?: boolean | undefined;
	headingId?: string | undefined;
	children: Snippet;
	class?: string | undefined;
} = $props();

const uid = $props.id();
const hid = $derived(headingId ?? `panel-${uid}`);
</script>

<section class={['panel', extra]} aria-labelledby={title ? hid : undefined}>
	{#if title || actions}
		<header class="head">
			<div class="titles">
				{#if title}<svelte:element this={`h${level}`} class="title" id={hid}>{title}</svelte:element>{/if}
				{#if description}<p class="desc">{description}</p>{/if}
			</div>
			{#if actions}<div class="actions">{@render actions()}</div>{/if}
		</header>
	{/if}
	<div class={['body', flush && 'flush']}>{@render children()}</div>
	{#if footer}<footer class="foot">{@render footer()}</footer>{/if}
</section>

<style>
	.panel {
		display: flex;
		flex-direction: column;
		min-inline-size: 0;
		border: 1px solid var(--line);
		background-color: var(--paper);
	}
	.head {
		display: flex;
		align-items: flex-start;
		gap: var(--s-4);
		padding: var(--s-4) var(--s-5) var(--s-3);
		border-block-end: var(--rule-soft);
	}
	.titles {
		display: grid;
		gap: 0.15rem;
		min-inline-size: 0;
		flex: 1;
	}
	.title {
		font-size: var(--fs-1);
	}
	h3.title {
		font-size: var(--fs-0);
	}
	.desc {
		color: var(--ink-soft);
		font-family: var(--f-serif);
		font-weight: 400;
		font-size: var(--fs--1);
	}
	.actions {
		display: flex;
		align-items: center;
		gap: var(--s-2);
		flex: none;
	}
	.body {
		padding: var(--s-4) var(--s-5) var(--s-5);
		min-inline-size: 0;
	}
	.body.flush {
		padding: 0;
	}
	.foot {
		display: flex;
		align-items: center;
		justify-content: flex-end;
		gap: var(--s-2);
		padding: var(--s-3) var(--s-5);
		border-block-start: 1px solid var(--line);
		background-color: var(--paper-lo);
	}
	@media (width < 40rem) {
		.head {
			flex-wrap: wrap;
			padding-inline: var(--s-4);
		}
		.body {
			padding-inline: var(--s-4);
		}
	}
</style>
