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

<div class="skeleton" role="status" aria-label={label} aria-busy="true">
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
	.skeleton {
		display: grid;
		gap: 0.7rem;
	}
	.bar {
		border-radius: var(--r-ctl);
		background-color: color-mix(in oklab, var(--ink) 8%, transparent);
		background-image: linear-gradient(
			90deg,
			transparent,
			color-mix(in oklab, var(--paper-hi) 70%, transparent) 50%,
			transparent
		);
		background-size: 200% 100%;
		background-repeat: no-repeat;
		animation: sheen 1.6s var(--ease-in-out) infinite;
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
	@keyframes sheen {
		from {
			background-position: 150% 0;
		}
		to {
			background-position: -50% 0;
		}
	}
	@media (prefers-reduced-motion: reduce) {
		.bar {
			animation: none;
			background-image: none;
		}
	}
</style>
