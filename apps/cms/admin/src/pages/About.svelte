<script lang="ts">
import { onMount } from 'svelte';
import Body from '../components/Body.svelte';
import Feedback from '../components/Feedback.svelte';
import CheckPanel from '../components/post/CheckPanel.svelte';
import PageHead from '../components/shell/PageHead.svelte';
import SaveBar from '../components/system/SaveBar.svelte';
import { fullTime, stamp } from '../components/time.ts';
import Button from '../components/ui/Button.svelte';
import Skeleton from '../components/ui/Skeleton.svelte';
import { admin, api } from '../lib/app.ts';
import { Review } from '../lib/review.svelte.ts';
import { aboutPage } from '../lib/settings.svelte.ts';
import { siteIndex } from '../lib/site-index.svelte.ts';

const model = aboutPage(api);
/** 一次都没存过时，这个时间是建库那一刻，不拿出来说。 */
const updatedAt = $derived(model.current?.body ? model.current.updatedAt : undefined);
onMount(() => {
	void model.load();
});

let body = $state<Body>();
const review = new Review(() => ({
	body: model.form?.body ?? '',
	context: siteIndex.ready && model.form ? siteIndex : undefined,
}));
</script>

<PageHead title="关于页">
	{#snippet actions()}
		{#if admin.readerOrigin}<Button variant="ghost" href={`${admin.readerOrigin}/about/`} target="_blank" rel="noopener">看前台 ↗</Button>{/if}
	{/snippet}
</PageHead>

{#if model.form}
	<p class="lead">
		开头的引用排成题句，每个二级标题排成一节。{#if updatedAt}上次保存于 <time class="latin" datetime={updatedAt} title={fullTime(updatedAt)}>{stamp(updatedAt)}</time>。{/if}
	</p>
	<Body bind:this={body} name="body" label="关于页正文" issues={review.issues} bind:value={model.form.body} />
	{#if review.issues.length || review.error}
		<section class="check">
			<h2>检查</h2>
			<CheckPanel issues={review.issues} error={review.error} onlocate={(line) => body?.locate(line)} />
		</section>
	{/if}
	<SaveBar what="关于页" {model} onsaved={() => admin.summary.load()} />
{:else}
	<Feedback task={model.loading} quiet retry={model.load} />
	{#if !model.loading.error}<Skeleton rows={6} label="正在读取关于页" />{/if}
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
