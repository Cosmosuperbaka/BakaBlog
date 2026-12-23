<script lang="ts">
import type { PostForm } from '@bakablog/contract';
import GitMerge from '@lucide/svelte/icons/git-merge';
import type { postEditor } from '../../lib/post-editor.svelte.ts';
import Feedback from '../Feedback.svelte';
import { bringIntoView } from '../locate.ts';
import { fullTime, when } from '../time.ts';
import Button from '../ui/Button.svelte';
import { fold } from '../ui/motion.ts';
import { ask } from '../ui/overlays.svelte.ts';
import { fieldLabels } from './fields.ts';

/**
 * 编辑冲突：列出我改过、对方改过、双方都改过的字段，讲清「用我的覆盖」会回退对方的哪些修改，
 * 再让人二选一。还没取回对方的版本时只给一个重新读取。
 * 出现时正文已经停用，焦点没有落处：自己滑进视野，接住焦点。
 */
let { model }: { model: ReturnType<typeof postEditor> } = $props();

const fields = $derived(model.conflictFields);
const groups = $derived(
	fields
		? ([
				['我改过', fields.local, 'mine'],
				['对方改过', fields.remote, 'theirs'],
				['双方都改过', fields.both, 'both'],
			] as const)
		: [],
);
const overwritten = $derived(fields ? fieldLabels(fields.overwritten) : []);
const busy = $derived(model.saving.busy || model.action.busy);

async function takeTheirs() {
	const mine = fields ? fieldLabels(fields.local) : [];
	if (
		model.dirty &&
		mine.length &&
		!(await ask({
			title: '载入对方的版本？',
			message: `你改过的${mine.join('、')}会被丢弃，换成对方的内容。`,
			confirm: '载入对方的版本',
			danger: true,
		}))
	)
		return;
	await model.resolve(false);
}
function arrive(panel: HTMLElement) {
	bringIntoView(panel, 'start');
	panel.focus({ preventScroll: true });
}
</script>

<section class="conflict" tabindex="-1" {@attach arrive} transition:fold aria-labelledby="conflict-title">
	<span class="mark" aria-hidden="true"><GitMerge size={18} strokeWidth={1.7} /></span>
	<div class="main">
		<h2 id="conflict-title">这篇文章在别处被改过</h2>
		{#if model.remote}
			{@const remote = model.remote}
			<p class="lead">
				你编辑期间，另一个标签页或 Agent 保存了新的版本（<time datetime={remote.updatedAt} title={fullTime(remote.updatedAt)}>{when(remote.updatedAt)}</time>）。你的修改都还在，选一种合并方式再继续。
			</p>
			<dl class="groups">
				{#each groups as [title, list, kind] (kind)}
					<div class="group" data-kind={kind}>
						<dt>{title}</dt>
						<dd>
							{#each fieldLabels(list as (keyof PostForm)[]) as name (name)}
								<span class="chip">{name}</span>
							{:else}
								<span class="none">无</span>
							{/each}
						</dd>
					</div>
				{/each}
			</dl>
			{#if overwritten.length}
				<p class="warn">「用我的覆盖」会回退对方改过的<strong>{overwritten.join('、')}</strong>。</p>
			{:else if model.dirty}
				<p class="calm">双方改的地方不重叠，可以把你的修改合并到对方的版本上。</p>
			{/if}
			<Feedback task={model.action} quiet />
			<div class="actions">
				<Button disabled={busy} onclick={takeTheirs}>载入对方的版本</Button>
				{#if model.canRetry}
					<Button variant="primary" busy={busy} onclick={() => model.resolve(true)}>在最新版本上重试</Button>
				{:else if model.dirty}
					<Button variant="primary" danger={overwritten.length > 0} busy={busy} onclick={() => model.resolve(true)}>
						{overwritten.length ? '用我的覆盖' : '合并我的修改'}
					</Button>
				{/if}
			</div>
		{:else}
			<p class="lead">还没取到对方的版本，你的修改已经先存在本机。</p>
			<Feedback task={model.loading} quiet />
			<div class="actions">
				<Button variant="primary" busy={model.loading.busy} onclick={model.loadRemote}>重新读取对方的版本</Button>
			</div>
		{/if}
	</div>
</section>

<style>
	.conflict {
		display: grid;
		grid-template-columns: auto minmax(0, 1fr);
		gap: var(--s-3);
		padding: var(--s-4) var(--s-5);
		border: 1px solid color-mix(in oklab, var(--red) 35%, var(--line));
		border-inline-start: 3px solid var(--red);
		outline: none;
		background: linear-gradient(var(--red-wash), var(--red-wash)), var(--paper);
	}
	.mark {
		color: var(--red);
		padding-block-start: 0.15rem;
	}
	.main {
		display: grid;
		gap: var(--s-3);
		min-inline-size: 0;
	}
	h2 {
		font-size: var(--fs-1);
		font-weight: 900;
		letter-spacing: 0.08em;
	}
	.lead,
	.calm {
		color: var(--ink-soft);
		font-size: var(--fs--1);
		line-height: 1.7;
	}
	.groups {
		display: grid;
		grid-template-columns: repeat(3, minmax(0, 1fr));
		gap: var(--s-2);
	}
	.group {
		display: grid;
		gap: 0.4rem;
		align-content: start;
		padding: var(--s-2) var(--s-3);
		background: var(--paper-hi);
		border: 1px solid var(--line);
	}
	dt {
		color: var(--ink-soft);
		font-size: var(--fs--2);
		letter-spacing: 0.12em;
	}
	dd {
		display: flex;
		flex-wrap: wrap;
		gap: 0.3rem;
	}
	.chip {
		padding: 0.05rem 0.5rem;
		background: var(--hover);
		font-size: var(--fs--1);
	}
	[data-kind='both'] .chip {
		background: var(--red-wash);
		color: var(--red);
	}
	.none {
		color: var(--ink-faint);
		font-size: var(--fs--1);
	}
	.warn {
		font-size: var(--fs--1);
		color: var(--red);
	}
	.warn strong {
		font-weight: inherit;
		text-decoration: underline dotted;
		text-underline-offset: 0.25em;
	}
	.actions {
		display: flex;
		flex-wrap: wrap;
		gap: var(--s-2);
	}
	@media (width < 48rem) {
		.groups {
			grid-template-columns: minmax(0, 1fr);
		}
	}
</style>
