<script lang="ts">
import CircleAlert from '@lucide/svelte/icons/circle-alert';
import CircleCheck from '@lucide/svelte/icons/circle-check';
import Info from '@lucide/svelte/icons/info';
import TriangleAlert from '@lucide/svelte/icons/triangle-alert';
import X from '@lucide/svelte/icons/x';
import { flip } from 'svelte/animate';
import { fly } from 'svelte/transition';
import { dismissToast, type Toast, toaster } from './overlays.svelte.ts';

/** toast() 的宿主，外壳里挂一次。整栏是常驻的读屏播报区，悬停或聚焦时暂停计时。 */
const icons = { ok: CircleCheck, info: Info, warn: TriangleAlert, danger: CircleAlert };
const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

function timer(node: HTMLElement, item: Toast) {
	let left = item.tone === 'danger' ? 7000 : 4000;
	let started = Date.now();
	let handle = setTimeout(() => dismissToast(item.id), left);
	const pause = () => {
		clearTimeout(handle);
		left -= Date.now() - started;
	};
	const resume = () => {
		started = Date.now();
		handle = setTimeout(() => dismissToast(item.id), Math.max(left, 1500));
	};
	node.addEventListener('pointerenter', pause);
	node.addEventListener('pointerleave', resume);
	node.addEventListener('focusin', pause);
	node.addEventListener('focusout', resume);
	return { destroy: () => clearTimeout(handle) };
}
</script>

<div class="toaster" role="status" aria-live="polite">
	{#each toaster.items as item (item.id)}
		{@const Icon = icons[item.tone]}
		<div
			class={['toast', item.tone]}
			use:timer={item}
			in:fly={{ y: reduce ? 0 : 12, duration: reduce ? 0 : 280 }}
			out:fly={{ x: reduce ? 0 : 24, duration: reduce ? 0 : 200 }}
			animate:flip={{ duration: reduce ? 0 : 240 }}
		>
			<Icon size={17} strokeWidth={1.7} aria-hidden="true" />
			<p>{item.message}</p>
			<button type="button" class="x" aria-label="关闭提示" onclick={() => dismissToast(item.id)}>
				<X size={14} strokeWidth={1.8} aria-hidden="true" />
			</button>
		</div>
	{/each}
</div>

<style>
	.toaster {
		position: fixed;
		inset-block-end: var(--s-5);
		inset-inline-end: var(--s-5);
		z-index: var(--z-toast);
		display: flex;
		flex-direction: column;
		align-items: flex-end;
		gap: var(--s-2);
		inline-size: min(24rem, calc(100vw - 2rem));
		pointer-events: none;
	}
	.toast {
		--tone: var(--malachite);
		display: flex;
		align-items: flex-start;
		gap: 0.6rem;
		inline-size: fit-content;
		max-inline-size: 100%;
		padding: 0.7rem 0.6rem 0.7rem 0.9rem;
		border: 1px solid var(--line-strong);
		border-inline-start: 3px solid var(--tone);
		border-radius: var(--r-sheet);
		background-color: var(--paper-hi);
		box-shadow: var(--shadow-float);
		color: var(--ink);
		pointer-events: auto;
	}
	.info {
		--tone: var(--ultramarine);
	}
	.warn {
		--tone: var(--gamboge);
	}
	.danger {
		--tone: var(--cinnabar);
	}
	.toast > :global(svg) {
		flex: none;
		margin-block-start: 0.15em;
		color: var(--tone);
	}
	p {
		line-height: 1.55;
	}
	.x {
		display: inline-grid;
		place-items: center;
		flex: none;
		inline-size: 1.5rem;
		block-size: 1.5rem;
		margin-inline-start: 0.25rem;
		padding: 0;
		border: 0;
		border-radius: var(--r-ctl);
		background: none;
		color: var(--ink-soft);
		cursor: pointer;
	}
	.x:hover {
		background-color: var(--hover);
		color: var(--ink);
	}
	@media (width < 40rem) {
		.toaster {
			inset-inline: var(--s-4);
			inset-block-end: var(--s-4);
			inline-size: auto;
		}
	}
</style>
