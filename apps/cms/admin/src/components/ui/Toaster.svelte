<script lang="ts">
import CircleAlert from '@lucide/svelte/icons/circle-alert';
import CircleCheck from '@lucide/svelte/icons/circle-check';
import Info from '@lucide/svelte/icons/info';
import TriangleAlert from '@lucide/svelte/icons/triangle-alert';
import X from '@lucide/svelte/icons/x';
import { flip } from 'svelte/animate';
import { on } from 'svelte/events';
import { fly } from 'svelte/transition';
import { ms } from './motion.ts';
import { dismissToast, type Toast, toaster } from './overlays.svelte.ts';

/**
 * toast() 的宿主，外壳里挂一次。整栏是常驻的读屏播报区，悬停或聚焦时暂停计时。
 * 模态框开着时，框外的东西点不到也念不出来：提示跟进那个框里，框关上再回来。
 * 用 popover 挂在顶层，框的缩放与裁切都牵连不到它。
 */
let box = $state<HTMLElement>();
function follow() {
	if (!box) return;
	const host = [...document.querySelectorAll('dialog[open]')].at(-1) ?? document.body;
	if (box.parentElement === host && box.matches(':popover-open')) return;
	host.append(box);
	box.showPopover();
}
$effect.pre(() => {
	if (toaster.items.length) follow();
});
$effect(() => on(document, 'close', follow, { capture: true }));

const icons = { ok: CircleCheck, info: Info, warn: TriangleAlert, danger: CircleAlert };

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

<div class="toaster" bind:this={box} popover="manual" role="status" aria-live="polite">
	{#each toaster.items as item (item.id)}
		{@const Icon = icons[item.tone]}
		<div
			class={['toast', item.tone]}
			use:timer={item}
			in:fly={{ y: 12, duration: ms('--t-3') }}
			out:fly={{ x: 24, duration: ms('--t-2') }}
			animate:flip={{ duration: ms('--t-3') }}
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
		inset: auto var(--s-5) var(--s-5) auto;
		display: flex;
		flex-direction: column;
		align-items: flex-end;
		gap: var(--s-2);
		inline-size: min(24rem, calc(100vw - 2rem));
		margin: 0;
		padding: 0;
		border: 0;
		overflow: visible;
		background: none;
		pointer-events: none;
	}
	.toast {
		--tone: var(--green);
		display: flex;
		align-items: flex-start;
		gap: 0.6rem;
		inline-size: fit-content;
		max-inline-size: 100%;
		padding: 0.7rem 0.6rem 0.7rem 0.9rem;
		border: 1px solid var(--ink);
		border-inline-start: 3px solid var(--tone);
		background-color: var(--paper-hi);
		color: var(--ink);
		pointer-events: auto;
	}
	.info {
		--tone: var(--ink-soft);
	}
	.warn {
		--tone: var(--ochre);
	}
	.danger {
		--tone: var(--red);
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
