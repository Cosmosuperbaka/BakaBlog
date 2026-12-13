<script lang="ts">
import { moonIcon } from 'virtual:patterns';
import { theme } from './theme.svelte.ts';

/**
 * 昼夜切换：按钮就是一枚月相，日间一弯淡月，夜间盈成满月（DESIGN.md「月」）。
 * 月相的盈亏跟着 --night 走，不需要脚本。withLabel 时旁边写出当前是日间还是夜间。
 */
let { withLabel = false }: { withLabel?: boolean | undefined } = $props();
const night = $derived(theme.scheme === 'dark');
</script>

<button
	type="button"
	class={['toggle', withLabel && 'wide']}
	aria-label={withLabel ? undefined : night ? '换成日间' : '换成夜间'}
	title={night ? '换成日间' : '换成夜间'}
	onclick={() => theme.toggle()}
>
	<span class="moon" aria-hidden="true">{@html moonIcon}</span>
	{#if withLabel}
		<span class="text">{night ? '夜间' : '日间'}</span>
		<span class="sr-only">，按下{night ? '换成日间' : '换成夜间'}</span>
	{/if}
</button>

<style>
	.toggle {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		gap: 0.4rem;
		block-size: var(--ctl-h);
		min-inline-size: var(--ctl-h);
		padding: 0;
		border: 0;
		border-radius: var(--r-ctl);
		background: none;
		color: var(--ink-soft);
		cursor: pointer;
		transition:
			background-color var(--t-1) var(--ease-out),
			color var(--t-1) var(--ease-out);
	}
	.wide {
		padding-inline: 0.4rem 0.7rem;
	}
	.toggle:hover {
		background-color: var(--hover);
		color: var(--ink);
	}
	.moon {
		display: inline-flex;
		font-size: 0.8rem;
	}
	.text {
		font-size: var(--fs--1);
		letter-spacing: 0.08em;
	}
</style>
