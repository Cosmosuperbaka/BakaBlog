<script lang="ts">
/**
 * 加载骨架：首次加载、还没有任何数据时占住版面，数据到了版面不跳。
 * 已经有数据、只是在刷新时不要用它，用按钮的 busy 或表格的 busy。
 * lines：几行文字；rows：几行列表（每行一条标题、一条短的说明）；block：给定高度的一块。
 */
let {
	lines = 0,
	rows = 0,
	block,
	label = '正在加载',
}: { lines?: number; rows?: number; block?: string | undefined; label?: string } = $props();
</script>

<div class="skeleton" role="status" aria-label={label} aria-busy="true" data-own-motion>
	{#if block}<div class="bar block" style:block-size={block}></div>{/if}
	{#each { length: lines } as _, index}
		<div class="bar line" style:inline-size={index === lines - 1 && lines > 1 ? '62%' : '100%'}></div>
	{/each}
	{#each { length: rows } as _, index}
		<div class="row">
			<div class="bar title" style:inline-size={`${58 + ((index * 17) % 30)}%`}></div>
			<div class="bar meta" style:inline-size={`${24 + ((index * 11) % 16)}%`}></div>
		</div>
	{/each}
</div>

<style>
	/* 稍等一下才显出来：很快就到的内容直接上，不先闪一下骨架。 */
	.skeleton {
		display: grid;
		gap: 0.7rem;
		animation: ui-appear var(--t-3) var(--ease-rise) var(--t-1) backwards;
	}
	.bar {
		position: relative;
		overflow: clip;
		background-color: color-mix(in oklab, var(--ink) 8%, transparent);
	}
	/* 一段亮光从左走到右，停下来时在条外。 */
	.bar::after {
		content: "";
		position: absolute;
		inset-block: 0;
		inset-inline-start: 0;
		inline-size: 30%;
		background-image: linear-gradient(
			90deg,
			transparent,
			color-mix(in oklab, var(--paper-hi) 70%, transparent) 50%,
			transparent
		);
		translate: -100% 0;
		animation: ui-sweep calc(var(--t-rise) * 2) linear infinite;
	}
	.line {
		block-size: 0.85rem;
	}
	.row {
		display: grid;
		gap: 0.45rem;
		padding-block: 0.65rem;
		border-block-end: 1px solid var(--line);
	}
	.title {
		block-size: 0.95rem;
	}
	.meta {
		block-size: 0.7rem;
	}
</style>
