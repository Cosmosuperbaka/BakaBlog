<script lang="ts">
import ArrowRight from '@lucide/svelte/icons/arrow-right';
import type { tags } from '../../lib/catalog.svelte.ts';
import Feedback from '../Feedback.svelte';
import Button from '../ui/Button.svelte';
import Dialog from '../ui/Dialog.svelte';
import Field from '../ui/Field.svelte';
import Input from '../ui/Input.svelte';
import Notice from '../ui/Notice.svelte';
import { toast } from '../ui/overlays.svelte.ts';
import Select from '../ui/Select.svelte';

type Mode = 'rename' | 'merge';

/**
 * 标签改名与合并共用一个对话框：改名让人输入新名字，合并让人从已有的标签里挑。
 * 目标已存在时，改名与合并是同一回事，所以改名时输入了已有的名字也会当场提示「将并入」。
 * 影响的内容数在确认之前就写明，成功后按服务端回报的实际数目提示。
 */
let {
	open = $bindable(false),
	model,
	mode,
	source,
}: {
	open?: boolean;
	model: ReturnType<typeof tags>;
	mode: Mode;
	/** 被改的标签与它现在用在几项内容（文章、作品，含回收站里的文章）上。 */
	source: { tag: string; count: number } | null;
} = $props();

const others = $derived(model.list.items.filter((item) => item.tag !== source?.tag));
const target = $derived(model.form.to.trim());
const existing = $derived(others.find((item) => item.tag === target));
const same = $derived(target === source?.tag);
const options = $derived(
	others.map((item) => ({ value: item.tag, label: `${item.tag}（${item.count}）` })),
);

$effect(() => {
	if (open && source) {
		model.form.from = source.tag;
		model.form.to = '';
		model.action.error = null;
	}
});

async function submit() {
	const merged = existing !== undefined;
	if (await model.rename()) {
		open = false;
		toast(
			model.updated
				? `${merged ? '已合并' : '已改名'}，改动了 ${model.updated} 项内容`
				: `${merged ? '已合并' : '已改名'}，没有内容需要改动`,
		);
	}
}
</script>

<Dialog bind:open busy={model.action.busy} size="sm" title={mode === 'merge' ? '合并标签' : '标签改名'}>
	{#if source}
		<div class="path">
			<code class="tag">{source.tag}</code>
			<ArrowRight size={16} strokeWidth={1.6} aria-hidden="true" />
			<code class={['tag', !target && 'blank']}>{target || '新的名字'}</code>
		</div>
		<form class="body" onsubmit={(event) => { event.preventDefault(); if (target && !same) void submit(); }}>
			{#if mode === 'merge'}
				<Field label="并入哪个标签" error={model.action.fields.to}>
					<Select name="to" placeholder="选择标签" {options} bind:value={() => model.form.to || undefined, (to) => (model.form.to = to ?? '')} />
				</Field>
			{:else}
				<Field label="新的名字" hint="最多 24 个字" error={model.action.fields.to}>
					<Input name="to" autofocus bind:value={model.form.to} />
				</Field>
			{/if}
			{#if existing}
				<Notice tone="warn" title={`「${existing.tag}」已经存在`}>
					「{source.tag}」用在 {source.count} 项内容上（含作品与回收站里的文章），这些内容会改用「{existing.tag}」，两个标签合成一个，不能拆回去。
				</Notice>
			{:else if target && !same}
				<Notice tone="info">「{source.tag}」用在 {source.count} 项内容上（含作品与回收站里的文章），这些内容里的标签都会改成「{target}」。</Notice>
			{:else if same}
				<Notice tone="info">新名字与原来相同，不会有任何改动。</Notice>
			{/if}
			<Feedback task={model.action} quiet inline />
			<button class="submit" type="submit" tabindex="-1" aria-hidden="true"></button>
		</form>
	{/if}
	{#snippet actions()}
		<Button variant="ghost" disabled={model.action.busy} onclick={() => (open = false)}>取消</Button>
		<Button variant="primary" busy={model.action.busy} disabled={!target || same} onclick={submit}>{existing || mode === 'merge' ? '合并' : '改名'}</Button>
	{/snippet}
</Dialog>

<style>
	.path {
		display: flex;
		align-items: center;
		justify-content: center;
		gap: var(--s-3);
		margin-block-end: var(--s-4);
		color: var(--ink-soft);
	}
	.tag {
		padding: 0.15rem 0.6rem;
		border: 1px solid var(--gold-line);
		border-radius: var(--r-seal);
		background-color: color-mix(in oklab, var(--gamboge) 9%, var(--paper-hi));
		color: var(--ink);
		font-family: inherit;
		font-size: var(--fs-0);
	}
	.tag.blank {
		border-style: dashed;
		background: none;
		color: var(--ink-faint);
	}
	.body {
		display: grid;
		gap: var(--s-4);
	}
	.submit {
		display: none;
	}
</style>
