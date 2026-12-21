<script lang="ts">
import type { Snippet } from 'svelte';
import { leave } from './motion.ts';

/**
 * 列表的一行：前置（复选框、图标、缩略图）、主标题与一行说明、行尾（徽标、时间、操作）。
 * 给 href 时标题是链接，整行可点（行尾的按钮仍各自响应）。
 */
let {
	title,
	href,
	selected = false,
	leading,
	meta,
	trailing,
	children,
}: {
	title?: string | undefined;
	href?: string | undefined;
	selected?: boolean | undefined;
	leading?: Snippet | undefined;
	/** 标题下的一行小字。 */
	meta?: Snippet | undefined;
	trailing?: Snippet | undefined;
	/** 不用 title 时自己排主体。 */
	children?: Snippet | undefined;
} = $props();
</script>

<li class={['row', selected && 'on', href && 'linked']} out:leave>
	{#if leading}<div class="leading">{@render leading()}</div>{/if}
	<div class="main">
		{#if title !== undefined}
			{#if href}<a class="title" {href}>{title || '（无标题）'}</a>{:else}<p class="title">{title || '（无标题）'}</p>{/if}
		{/if}
		{@render children?.()}
		{#if meta}<div class="meta">{@render meta()}</div>{/if}
	</div>
	{#if trailing}<div class="trailing">{@render trailing()}</div>{/if}
</li>

<style>
	.row {
		position: relative;
		isolation: isolate;
		display: flex;
		align-items: center;
		gap: var(--s-3);
		min-block-size: 3rem;
		padding: 0.6rem var(--s-5);
		border-block-end: 1px solid var(--line);
		transition: background-color var(--t-1) var(--ease-rise);
	}
	.row:last-child {
		border-block-end: 0;
	}
	.row:hover {
		background-color: var(--hover);
	}
	/* 选中的底色画在伪元素里，换一行时整块滑过去。 */
	.on::before {
		content: "";
		position: absolute;
		inset: 0;
		z-index: -1;
		background-color: var(--red-wash);
	}
	.leading,
	.trailing {
		display: flex;
		align-items: center;
		gap: var(--s-2);
		flex: none;
	}
	.trailing {
		color: var(--ink-soft);
		font-size: var(--fs--1);
		/* 行尾的按钮要盖在整行链接的点击层上面。 */
		position: relative;
		z-index: 1;
	}
	.main {
		flex: 1;
		display: grid;
		gap: 0.15rem;
		min-inline-size: 0;
	}
	.title {
		overflow: hidden;
		color: var(--ink);
		text-overflow: ellipsis;
		white-space: nowrap;
		text-decoration: none;
	}
	a.title:hover {
		color: var(--ink);
	}
	/* 整行可点：标题链接的点击区铺满一行。 */
	.linked a.title::after {
		content: "";
		position: absolute;
		inset: 0;
	}
	.linked a.title:focus-visible {
		outline: 0;
	}
	.linked:has(a.title:focus-visible) {
		outline: 2px solid var(--focus);
		outline-offset: -2px;
	}
	.meta {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 0.25rem 0.75rem;
		color: var(--ink-soft);
		font-size: var(--fs--1);
	}
	.leading {
		position: relative;
		z-index: 1;
	}
</style>
