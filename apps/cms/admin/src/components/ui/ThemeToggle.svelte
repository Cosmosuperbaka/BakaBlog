<script lang="ts">
import { turn } from '@bakablog/design/turn';
import { flushSync } from 'svelte';
import { theme } from './theme.svelte.ts';

/**
 * 昼夜切换：与前台同一个半黑半白的圆，夜间翻个面。
 * withLabel 时旁边写出当前是日间还是夜间。
 */
let { withLabel = false }: { withLabel?: boolean | undefined } = $props();
const night = $derived(theme.scheme === 'dark');
// 翻面时浏览器在回调结束那一刻拍下新的一面，文字与图标要赶在那之前换好。
function flip(event: MouseEvent & { currentTarget: HTMLElement }) {
	turn(event.currentTarget, () => {
		theme.toggle();
		flushSync();
	});
}
</script>

<button
	type="button"
	class={['toggle', withLabel && 'wide', night && 'night']}
	aria-label={withLabel ? undefined : night ? '换成日间' : '换成夜间'}
	title={night ? '换成日间' : '换成夜间'}
	onclick={flip}
>
	<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="8" /><path class="half" d="M12 4a8 8 0 0 1 0 16z" /></svg>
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
		gap: 0.5rem;
		block-size: var(--ctl-h);
		min-inline-size: var(--ctl-h);
		padding: 0;
		border: 0;
		background: none;
		color: var(--ink);
		cursor: pointer;
		transition: color var(--t-1) var(--ease-rise);
	}
	.toggle:hover {
		color: var(--red);
	}
	.wide {
		padding-inline: 0.5rem 0.75rem;
		font-size: var(--fs--1);
	}
	svg {
		inline-size: 1.25rem;
		block-size: 1.25rem;
		fill: none;
		stroke: currentColor;
		stroke-width: 1.8;
	}
	.half {
		fill: currentColor;
		stroke: none;
		transform-origin: center;
		transition: rotate var(--t-2) var(--ease-rise);
	}
	.night .half {
		rotate: 180deg;
	}
</style>
