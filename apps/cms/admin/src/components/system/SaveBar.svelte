<script lang="ts">
import Button from '../ui/Button.svelte';
import Tick from '../ui/Tick.svelte';

/**
 * 设置页底部的保存条，贴着窗口下沿：有未保存的修改时亮出提示与「放弃」，
 * 保存成功后短暂显示「已保存」。没有改动时「保存」仍可按，只是不再催。
 */
let {
	dirty,
	saved,
	busy,
	label = '保存',
	onsave,
	onreset,
}: {
	dirty: boolean;
	saved: boolean;
	busy: boolean;
	label?: string | undefined;
	onsave: () => unknown;
	/** 放弃修改：回到服务端当前的内容。 */
	onreset: () => unknown;
} = $props();
</script>

<div class={['bar', dirty && 'dirty']}>
	<p class="state" role="status">
		{#if dirty}
			<span class="words appear"><span class="dot" aria-hidden="true"></span>有未保存的修改</span>
		{:else if saved}
			<span class="words appear"><Tick size={15} />已保存</span>
		{:else}
			<span class="words appear">没有未保存的修改</span>
		{/if}
	</p>
	<div class="buttons">
		{#if dirty}<span class="appear"><Button variant="ghost" disabled={busy} onclick={onreset}>放弃修改</Button></span>{/if}
		<Button variant="primary" {busy} onclick={onsave}>{label}</Button>
	</div>
</div>

<style>
	.bar {
		position: sticky;
		inset-block-end: 0;
		z-index: 5;
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: var(--s-4);
		padding: var(--s-3) var(--s-4);
		border: var(--rule);
		background-color: var(--paper-hi);
	}
	.state {
		margin: 0;
		color: var(--ink-soft);
		font-size: var(--fs--1);
	}
	.words {
		display: inline-flex;
		align-items: center;
		gap: 0.5rem;
	}
	.dirty .state {
		color: var(--ink);
	}
	.dot {
		inline-size: 0.5rem;
		block-size: 0.5rem;
		border-radius: 999px;
		background-color: var(--ochre);
	}
	.buttons {
		display: flex;
		align-items: center;
		gap: var(--s-2);
	}
</style>
