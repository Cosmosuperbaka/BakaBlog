<script lang="ts">
import { onMount } from 'svelte';
import Body from '../components/Body.svelte';
import Feedback from '../components/Feedback.svelte';
import CheckPanel from '../components/post/CheckPanel.svelte';
import PageHead from '../components/shell/PageHead.svelte';
import SaveBar from '../components/system/SaveBar.svelte';
import { fullTime, stamp } from '../components/time.ts';
import Button from '../components/ui/Button.svelte';
import Notice from '../components/ui/Notice.svelte';
import { ask } from '../components/ui/overlays.svelte.ts';
import Skeleton from '../components/ui/Skeleton.svelte';
import { admin, api } from '../lib/app.ts';
import { guardUnsaved } from '../lib/leave-guard.svelte.ts';
import { Review } from '../lib/review.svelte.ts';
import { aboutPage } from '../lib/settings.svelte.ts';
import { siteIndex } from '../lib/site-index.svelte.ts';

const model = aboutPage(api);
guardUnsaved(() => model.dirty);
onMount(() => {
	void model.load();
});

let body = $state<Body>();
const review = new Review(() => ({
	body: model.form?.body ?? '',
	context: siteIndex.ready && model.form ? siteIndex : undefined,
}));

async function save() {
	if (await model.save()) void admin.summary.load();
}
async function overwrite() {
	if (await model.overwrite()) void admin.summary.load();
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

<PageHead title="关于页">
	{#snippet actions()}
		{#if admin.readerOrigin}<Button variant="ghost" href={`${admin.readerOrigin}/about/`} target="_blank" rel="noopener">看前台 ↗</Button>{/if}
	{/snippet}
</PageHead>

{#if model.conflict}
	<Notice tone="warn" title="关于页在别处被改过">
		你写的还在下面，没有丢。可以载入最新的内容重新改，也可以用你的这一份盖过去。
		{#snippet actions()}
			<Button size="sm" disabled={model.saving.busy} busy={model.loading.busy} onclick={reload}>重新载入</Button>
			<Button size="sm" danger busy={model.saving.busy} disabled={model.loading.busy} onclick={overwrite}>用我的覆盖</Button>
		{/snippet}
	</Notice>
{/if}
<Feedback task={model.loading} quiet retry={model.form ? reload : model.load} />

{#if model.form}
	<p class="lead">
		开头的引用排成题句，每个二级标题排成一节。{#if model.updatedAt}上次保存于 <time class="latin" datetime={model.updatedAt} title={fullTime(model.updatedAt)}>{stamp(model.updatedAt)}</time>。{/if}
	</p>
	<Body bind:this={body} name="body" label="关于页正文" issues={review.issues} bind:value={model.form.body} />
	{#if review.issues.length || review.error}
		<section class="check">
			<h2>检查</h2>
			<CheckPanel issues={review.issues} error={review.error} onlocate={(line) => body?.locate(line)} />
		</section>
	{/if}
	<SaveBar dirty={model.dirty} saved={model.saved} task={model.saving} onsave={save} onreset={model.reset} />
{:else if !model.loading.error}
	<Skeleton rows={6} label="正在读取关于页" />
{/if}

<style>
	.lead {
		margin-block-end: var(--s-4);
		color: var(--ink-soft);
	}
	.check {
		margin-block: var(--s-5);
	}
	.check h2 {
		margin-block-end: var(--s-2);
		font-size: var(--fs-0);
	}
</style>
