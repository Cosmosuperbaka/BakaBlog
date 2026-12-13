<script lang="ts">
import { onMount } from 'svelte';
import Body from '../components/Body.svelte';
import Feedback from '../components/Feedback.svelte';
import { trackDirty } from '../components/system/dirty.svelte.ts';
import SaveBar from '../components/system/SaveBar.svelte';
import EmptyState from '../components/ui/EmptyState.svelte';
import Panel from '../components/ui/Panel.svelte';
import Skeleton from '../components/ui/Skeleton.svelte';
import { api } from '../lib/app.ts';
import { writingGuide } from '../lib/settings.svelte.ts';

const model = writingGuide(api);
// 只有 conventions 会被提交，其余是系统给出的事实；比对时也只看它。
const tracker = trackDirty(() => (model.form ? { conventions: model.form.conventions } : null));

onMount(() => {
	void model.load();
});
</script>

<svelte:window onbeforeunload={(event) => tracker.dirty && event.preventDefault()} />

<div class="page">
	<p class="lede">这是写给 Agent 的说明书：Agent 在发文前会先读到你的约定，再加上下面由系统给出的写法与已有的标签。</p>
	<Feedback task={model.task} quiet retry={model.load} />

	{#if model.form}
		<div class="layout">
			<div class="main">
				<Panel title="我的约定" description="语气、标签怎么用、哪些事要先问你。用 Markdown 写，最多 20000 字。">
					<fieldset class="editor" disabled={model.task.busy}>
						<Body name="conventions" bind:value={model.form.conventions} />
					</fieldset>
					{#if model.task.fields.conventions}<p class="error" role="alert">{model.task.fields.conventions}</p>{/if}
				</Panel>
				<SaveBar dirty={tracker.dirty} saved={model.saved} busy={model.task.busy} label="保存约定" onsave={model.save} onreset={model.load} />
			</div>

			<aside class="facts" aria-label="系统给出的事实">
				<Panel title="栏目" description="Agent 建草稿时要选一个栏目。" level={3} flush>
					<ul class="plain">
						{#each model.form.channels as channel (channel.key)}
							<li><strong>{channel.name}</strong><span>{channel.note}</span></li>
						{/each}
					</ul>
				</Panel>
				<Panel title="已有标签" description="写新文章时尽量复用。" level={3}>
					{#if model.form.tags.length}
						<ul class="chips">
							{#each model.form.tags as item (item.tag)}<li class="chip">{item.tag}<span class="n">{item.count}</span></li>{/each}
						</ul>
					{:else}
						<EmptyState compact title="还没有标签" description="发布带标签的文章后会出现在这里。" />
					{/if}
				</Panel>
				<Panel title="已有系列" description="系列名要和这里写的一致。" level={3}>
					{#if model.form.series.length}
						<ul class="chips">
							{#each model.form.series as item (item.name)}<li class="chip">{item.name}<span class="n">{item.count}</span></li>{/each}
						</ul>
					{:else}
						<EmptyState compact title="还没有系列" />
					{/if}
				</Panel>
			</aside>
		</div>

		<Panel title="正文写法" description="渲染器支持的 Markdown 写法，Agent 同样会读到这一份。">
			<!-- svelte-ignore a11y_no_noninteractive_tabindex -->
			<pre class="syntax" role="region" aria-label="正文写法" tabindex="0">{model.form.syntax}</pre>
		</Panel>
	{:else if model.task.busy || !model.task.error}
		<Panel title="我的约定"><Skeleton rows={6} /></Panel>
	{/if}
</div>

<style>
	.page {
		display: grid;
		gap: var(--s-5);
		max-inline-size: 72rem;
	}
	.lede {
		margin: 0;
		color: var(--ink-soft);
		max-inline-size: 44rem;
	}
	.layout {
		display: grid;
		grid-template-columns: minmax(0, 1fr) 20rem;
		gap: var(--s-5);
		align-items: start;
	}
	.main {
		display: grid;
		gap: var(--s-4);
		min-inline-size: 0;
	}
	.facts {
		display: grid;
		gap: var(--s-4);
		min-inline-size: 0;
	}
	.editor {
		min-inline-size: 0;
		margin: 0;
		padding: 0;
		border: 0;
	}
	.editor :global(label) {
		display: grid;
		gap: var(--s-2);
		font-size: var(--fs--1);
		color: var(--ink-soft);
	}
	.editor :global(textarea) {
		inline-size: 100%;
		min-block-size: 22rem;
		padding: var(--s-3);
		border: 1px solid var(--line);
		border-radius: var(--r-ctl);
		background-color: var(--paper-hi);
		color: var(--ink);
		font: inherit;
		line-height: 1.7;
		resize: vertical;
	}
	.editor :global(textarea:focus-visible) {
		outline: 2px solid var(--ultramarine);
		outline-offset: 1px;
	}
	.error {
		margin: var(--s-2) 0 0;
		color: var(--cinnabar);
		font-size: var(--fs--1);
	}
	.plain {
		display: grid;
		margin: 0;
		padding: 0;
		list-style: none;
	}
	.plain li {
		display: grid;
		gap: 0.1rem;
		padding: var(--s-3) var(--s-5);
	}
	.plain li + li {
		border-block-start: 1px solid var(--line);
	}
	.plain span {
		color: var(--ink-soft);
		font-size: var(--fs--1);
	}
	.chips {
		display: flex;
		flex-wrap: wrap;
		gap: var(--s-2);
		margin: 0;
		padding: 0;
		list-style: none;
	}
	.chip {
		display: inline-flex;
		align-items: baseline;
		gap: 0.4em;
		padding: 0.1rem 0.6rem;
		border: 1px solid var(--line);
		border-radius: var(--r-round);
		background-color: var(--paper-hi);
		font-size: var(--fs--1);
	}
	.n {
		color: var(--ink-faint);
		font-size: var(--fs--2);
		font-variant-numeric: tabular-nums;
	}
	.syntax {
		margin: 0;
		max-block-size: 24rem;
		overflow: auto;
		padding: var(--s-3);
		border-radius: var(--r-ctl);
		background-color: var(--paper-lo);
		font-family: var(--f-mono);
		font-size: var(--fs--1);
		line-height: 1.7;
		white-space: pre-wrap;
		overflow-wrap: anywhere;
	}
	@media (width < 64rem) {
		.layout {
			grid-template-columns: minmax(0, 1fr);
		}
	}
</style>
