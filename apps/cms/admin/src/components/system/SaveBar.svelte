<script lang="ts">
import TriangleAlert from '@lucide/svelte/icons/triangle-alert';
import { guardUnsaved } from '../../lib/leave-guard.svelte.ts';
import type { Settings } from '../../lib/settings.svelte.ts';
import Feedback from '../Feedback.svelte';
import { isSaveKey } from '../keys.ts';
import { locateField } from '../locate.ts';
import Button from '../ui/Button.svelte';
import Notice from '../ui/Notice.svelte';
import { ask } from '../ui/overlays.svelte.ts';
import Tick from '../ui/Tick.svelte';

/**
 * 设置页底部的保存条，贴着窗口下沿：有没有改动、保存成没成都在这里说。
 * 页面很长，出错时表单多半已经滚到别处，所以失败的原因与重试跟着保存条走，
 * 填错的栏目直接滚过去聚焦。保存键与离页前的确认也在这里接。
 * 别处先改过时手上的内容不丢，重新载入还是覆盖由站主决定。
 */
let {
	what,
	model,
	label = '保存',
	onsaved,
}: {
	/** 这一份的叫法，例如“关于页”。 */
	what: string;
	model: Settings;
	label?: string | undefined;
	/** 存好之后，别处要跟着更新的东西。 */
	onsaved?: (() => unknown) | undefined;
} = $props();

const { loading, saving } = $derived(model);
const wrong = $derived(Object.keys(saving.fields));
guardUnsaved(() => model.dirty);

async function save(write = model.save) {
	const active = document.activeElement;
	if (await write()) void onsaved?.();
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
	if (confirmed) model.reset();
}
async function reload() {
	const confirmed =
		!model.dirty ||
		(await ask({
			title: '载入最新的内容？',
			message: '你在这里改的部分会被换掉，不能恢复。',
			confirm: '重新载入',
			danger: true,
		}));
	if (confirmed) await model.load();
}
</script>

<svelte:window
	onkeydown={(event) => {
		if (isSaveKey(event) && model.dirty && !saving.busy) void save();
	}}
/>

<div class="dock">
	{#if model.conflict}
		<Notice tone="warn" title={`${what}在别处被改过`}>
			你改的都还在。可以载入最新的内容重新改，也可以用你的这一份盖过去。
			{#snippet actions()}
				<Button size="sm" busy={loading.busy} disabled={saving.busy} onclick={reload}>重新载入</Button>
				<Button size="sm" danger busy={saving.busy} disabled={loading.busy} onclick={() => save(model.overwrite)}>用我的覆盖</Button>
			{/snippet}
		</Notice>
	{:else}
		<Feedback task={saving} quiet inline retry={() => save()} />
	{/if}
	<Feedback task={loading} quiet retry={model.load} />
	<div class={['bar', model.dirty && 'dirty']}>
		<p class="state" role="status">
			{#if saving.error}
				<span class="words failed appear"><TriangleAlert size={15} strokeWidth={1.8} aria-hidden="true" />{wrong.length ? `没有保存，有 ${wrong.length} 处要改` : '没能保存'}</span>
				{#if wrong.length}<Button variant="ghost" size="sm" onclick={() => locateField(...wrong)}>去改</Button>{/if}
			{:else if model.dirty}
				<span class="words appear"><span class="dot" aria-hidden="true"></span>有未保存的修改</span>
			{:else if model.saved}
				<span class="words appear"><Tick size={15} />已保存</span>
			{:else}
				<span class="words appear">没有未保存的修改</span>
			{/if}
		</p>
		<div class="buttons">
			{#if model.dirty}<span class="appear"><Button variant="ghost" disabled={saving.busy} onclick={reset}>放弃修改</Button></span>{/if}
			<Button variant="primary" busy={saving.busy} title="Ctrl+S" onclick={() => save()}>{label}</Button>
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
