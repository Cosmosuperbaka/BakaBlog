<script lang="ts">
import TriangleAlert from '@lucide/svelte/icons/triangle-alert';
import type { Task } from '../../lib/state.svelte.ts';
import Feedback from '../Feedback.svelte';
import { isSaveKey } from '../keys.ts';
import { locateField } from '../locate.ts';
import Button from '../ui/Button.svelte';
import { ask } from '../ui/overlays.svelte.ts';
import Tick from '../ui/Tick.svelte';

/**
 * 设置页底部的保存条，贴着窗口下沿：有没有改动、保存成没成都在这里说。
 * 页面很长，出错时表单多半已经滚到别处，所以失败的原因与重试跟着保存条走，
 * 填错的栏目直接滚过去聚焦。保存键也在这里接。
 */
let {
	dirty,
	saved,
	task,
	label = '保存',
	onsave,
	onreset,
}: {
	dirty: boolean;
	saved: boolean;
	/** 保存这个动作本身，不含读取。 */
	task: Task;
	label?: string | undefined;
	onsave: () => Promise<unknown>;
	/** 放弃修改：回到上次保存的内容。 */
	onreset: () => void;
} = $props();

const wrong = $derived(Object.keys(task.fields));

async function save() {
	const active = document.activeElement;
	await onsave();
	if (wrong.length) locateField(...wrong);
	// 保存时表单整组停用，焦点会掉到页面上；存好了送回原处，接着改。
	else if (active instanceof HTMLElement && document.activeElement === document.body)
		active.focus({ preventScroll: true });
}
async function reset() {
	const confirmed = await ask({
		title: '放弃没保存的修改？',
		message: '会回到上次保存的内容，刚才改的不能恢复。',
		confirm: '放弃修改',
		danger: true,
	});
	if (confirmed) onreset();
}
</script>

<svelte:window
	onkeydown={(event) => {
		if (isSaveKey(event) && dirty && !task.busy) void save();
	}}
/>

<div class="dock">
	<Feedback {task} quiet inline retry={save} />
	<div class={['bar', dirty && 'dirty']}>
		<p class="state" role="status">
			{#if task.error}
				<span class="words failed appear"><TriangleAlert size={15} strokeWidth={1.8} aria-hidden="true" />{wrong.length ? `没有保存，有 ${wrong.length} 处要改` : '没能保存'}</span>
				{#if wrong.length}<Button variant="ghost" size="sm" onclick={() => locateField(...wrong)}>去改</Button>{/if}
			{:else if dirty}
				<span class="words appear"><span class="dot" aria-hidden="true"></span>有未保存的修改</span>
			{:else if saved}
				<span class="words appear"><Tick size={15} />已保存</span>
			{:else}
				<span class="words appear">没有未保存的修改</span>
			{/if}
		</p>
		<div class="buttons">
			{#if dirty}<span class="appear"><Button variant="ghost" disabled={task.busy} onclick={reset}>放弃修改</Button></span>{/if}
			<Button variant="primary" busy={task.busy} title="Ctrl+S" onclick={save}>{label}</Button>
		</div>
	</div>
</div>

<style>
	.dock {
		position: sticky;
		inset-block-end: 0;
		z-index: 5;
		background-color: var(--paper);
	}
	.bar {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: var(--s-4);
		padding: var(--s-3) var(--s-4);
		border: var(--rule);
		background-color: var(--paper-hi);
	}
	.state {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 0.25rem;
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
	.state .failed {
		color: var(--red);
	}
	.dot {
		inline-size: 0.5rem;
		block-size: 0.5rem;
		border-radius: 50%;
		background-color: var(--ochre);
	}
	.buttons {
		display: flex;
		align-items: center;
		gap: var(--s-2);
	}
</style>
