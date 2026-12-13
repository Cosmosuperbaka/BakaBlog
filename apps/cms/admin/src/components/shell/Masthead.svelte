<script lang="ts">
import { paths } from '../../lib/admin.svelte.ts';

/**
 * 侧栏的题头：一小片金箔地，站名竖排在印旁边。整个管理界面只有这里与登录页贴金。
 * compact 用在窄窗口的顶栏：站名横排、不铺金。
 */
let { compact = false }: { compact?: boolean | undefined } = $props();
</script>

<a class={['masthead', compact ? 'compact' : 'pt-leaf']} href={paths.dashboard} aria-label="忘却之庭后台，回到概览">
	{#if !compact}<span class="pt-dust pt-dust--tr dust" aria-hidden="true"></span>{/if}
	<span class="name" aria-hidden="true">忘却之庭</span>
	<span class="pt-seal pt-seal--tall seal" aria-hidden="true">庭主</span>
	<span class="sub" aria-hidden="true">后台</span>
</a>

<style>
	.masthead {
		display: flex;
		align-items: flex-end;
		gap: 0.65rem;
		padding: var(--s-4) var(--s-5) var(--s-3);
		color: var(--ink);
		text-decoration: none;
		overflow: hidden;
	}
	.pt-leaf {
		--pt-leaf-tile: 420px;
		/* 印钤在金地上，留白处透出金来。 */
		--pt-seal-ground: var(--leaf);
		--pt-dust-size: 9rem;
		border-block-end: 1px solid var(--leaf-deep);
	}
	.dust {
		opacity: 0.7;
	}
	.name {
		font-family: var(--f-display);
		font-weight: var(--w-display);
		font-size: 1.375rem;
		line-height: 1;
		letter-spacing: 0.14em;
		writing-mode: vertical-rl;
		text-orientation: upright;
	}
	.seal {
		font-family: var(--f-display);
		font-size: 0.8rem;
		writing-mode: vertical-rl;
		letter-spacing: 0.1em;
		margin-block-end: 0.1rem;
	}
	.sub {
		margin-inline-start: auto;
		color: color-mix(in oklab, var(--ink) 72%, var(--leaf));
		font-family: var(--f-kai);
		font-size: var(--fs--1);
		letter-spacing: 0.4em;
		writing-mode: vertical-rl;
	}
	.masthead:focus-visible {
		outline-offset: -4px;
	}
	.compact {
		align-items: center;
		padding: 0;
	}
	.compact .name {
		writing-mode: horizontal-tb;
		font-size: var(--fs-1);
		letter-spacing: 0.14em;
	}
	.compact .seal {
		font-size: 0.6rem;
	}
	.compact .sub {
		display: none;
	}
</style>
