<script lang="ts">
import { flip } from 'svelte/animate';
import { fly } from 'svelte/transition';
import { toasts } from '../lib/state.svelte.ts';
</script>

<div class="toasts" aria-live="polite">
	{#each toasts as item (item.id)}
		<p
			class="toast"
			class:error={item.kind === 'error'}
			role={item.kind === 'error' ? 'alert' : 'status'}
			in:fly={{ y: 16, duration: 320 }}
			out:fly={{ y: -8, duration: 200 }}
			animate:flip={{ duration: 240 }}
		>
			{item.text}
		</p>
	{/each}
</div>

<style>
	.toasts {
		position: fixed;
		inset: auto 0 1.5rem;
		display: grid;
		justify-items: center;
		gap: 0.5rem;
		pointer-events: none;
		z-index: 50;
		padding-inline: 1rem;
	}
	.toast {
		background: var(--ink);
		color: var(--paper);
		padding: 0.5rem 1.2rem;
		border-radius: 999px;
		max-width: 36rem;
		box-shadow: 0 12px 30px -12px color-mix(in srgb, var(--ink) 60%, transparent);
	}
	.toast.error {
		background: var(--life);
		border-radius: 10px;
	}
</style>
