<script lang="ts">
import ArrowLeft from '@lucide/svelte/icons/arrow-left';
import RotateCcw from '@lucide/svelte/icons/rotate-ccw';
import { editPath, revisionPath } from '../../lib/admin.svelte.ts';
import type { postEditor } from '../../lib/post-editor.svelte.ts';
import Feedback from '../Feedback.svelte';
import PageHead from '../shell/PageHead.svelte';
import { fullTime, when } from '../time.ts';
import Button from '../ui/Button.svelte';
import EmptyState from '../ui/EmptyState.svelte';
import List from '../ui/List.svelte';
import ListRow from '../ui/ListRow.svelte';
import Notice from '../ui/Notice.svelte';
import { ask, toast } from '../ui/overlays.svelte.ts';
import Skeleton from '../ui/Skeleton.svelte';
import DiffView from './DiffView.svelte';

/** 历史版本：左边按时间列出，右边是选中版本与当前文章的逐行差异，可以恢复。 */
let { model }: { model: ReturnType<typeof postEditor> } = $props();

const post = $derived(model.post);
const revision = $derived(model.revision);
const published = $derived(post?.status === 'published');
const blocked = $derived(
	model.status === 'conflict' || model.backups.length > 0 || model.dirty || model.action.busy,
);

async function restore() {
	if (!revision) return;
	if (
		!(await ask({
			title: '恢复到这个版本？',
			message: `标题与正文会换成 ${fullTime(revision.createdAt)} 的样子。${published ? '这篇文章已经发布，下次部署后读者看到的就是这一版。' : ''}现在的内容也会留一个版本，随时能找回。`,
			confirm: published ? '恢复并更新' : '恢复这个版本',
		}))
	)
		return;
	if (await model.restore(revision.id))
		toast(published ? '已恢复并更新，部署后读者就能看到' : '已恢复，记得检查后再发布');
}
</script>

{#if !post}
	{#if model.loading.error}
		<Feedback task={model.loading} />
	{:else}
		<Skeleton block="24rem" label="正在读取历史版本" />
	{/if}
{:else}
	<div class="history enter">
		<PageHead title="历史版本">
			{#snippet actions()}<Button icon={ArrowLeft} href={editPath(post.id)}>回到文章</Button>{/snippet}
		</PageHead>
		<p class="name">《{post.title}》</p>
		{#if model.restoredId}<Notice tone="ok">已恢复到所选版本，恢复前的内容也留了一个版本。</Notice>{/if}
		{#if blocked && !model.action.busy}
			<Notice tone="warn">这篇文章还有没处理完的修改（本地备份、冲突或未更新的内容），先回到文章处理，再来恢复。</Notice>
		{/if}
		<Feedback task={model.history} retry={() => model.listRevisions()} />
		<Feedback task={model.action} quiet />

		<div class="cols">
			<nav class="list" aria-label="版本列表">
				{#if model.history.busy && !model.revisions.length}
					<Skeleton rows={6} />
				{:else if !model.revisions.length}
					<EmptyState compact title="还没有历史版本" description="保存过的内容会按时间留在这里。" />
				{:else}
					<List label="历史版本" busy={model.history.busy}>
						{#each model.revisions as item, index (item.id)}
							<ListRow title={when(item.createdAt)} href={revisionPath(item.postId, item.id)} selected={revision?.id === item.id}>
								{#snippet meta()}
									<span>{item.author}</span><span>{item.words.toLocaleString('zh-CN')} 字</span>
								{/snippet}
								{#snippet trailing()}{#if index === 0}<span class="latest">最新</span>{/if}{/snippet}
								{#if item.title !== post.title}<span class="old-title">《{item.title}》</span>{/if}
							</ListRow>
						{/each}
					</List>
				{/if}
			</nav>

			<section class="view" aria-label="版本内容">
				{#if revision}
					{#key revision.id}
						<div class="shown enter">
							<header class="head">
								<div>
									<h2><time datetime={revision.createdAt}>{fullTime(revision.createdAt)}</time></h2>
									<p>由 {revision.author} 保存 · 删线的是这个版本有、现在没有的，加底色的是之后新写的</p>
								</div>
								<Button variant="primary" icon={RotateCcw} busy={model.action.busy} disabled={blocked} onclick={restore}>恢复这个版本</Button>
							</header>
							{#if revision.title !== post.title}
								<p class="retitle"><span class="del">{revision.title}</span><span aria-hidden="true">→</span><span class="add">{post.title}</span></p>
							{/if}
							<DiffView before={revision.body} after={post.body} />
						</div>
					{/key}
				{:else if model.history.busy}
					<Skeleton lines={12} />
				{:else}
					<EmptyState title="选一个版本" description="点一个时间，这里会标出它和现在的文章有哪些不同。" />
				{/if}
			</section>
		</div>
	</div>
{/if}

<style>
	.history {
		display: flex;
		flex-direction: column;
		gap: var(--s-4);
		max-inline-size: 72rem;
		margin-inline: auto;
	}
	.name {
		color: var(--ink-soft);
	}
	.cols {
		display: grid;
		grid-template-columns: 18rem minmax(0, 1fr);
		gap: var(--s-5);
		align-items: start;
	}
	.list {
		position: sticky;
		inset-block-start: var(--s-4);
		max-block-size: calc(100dvh - 8rem);
		overflow-y: auto;
		border: 1px solid var(--line);
		background: var(--paper);
		scrollbar-width: thin;
	}
	.latest {
		color: var(--ink-soft);
		font-size: var(--fs--2);
		letter-spacing: 0.08em;
	}
	.old-title {
		color: var(--ink-soft);
		font-family: var(--f-serif);
		font-size: var(--fs--1);
	}
	.view {
		min-inline-size: 0;
	}
	.shown {
		display: grid;
		gap: var(--s-3);
	}
	.head {
		display: flex;
		flex-wrap: wrap;
		align-items: flex-end;
		justify-content: space-between;
		gap: var(--s-3);
	}
	h2 {
		font-size: var(--fs-1);
		font-weight: 900;
		letter-spacing: 0.06em;
		font-variant-numeric: tabular-nums;
	}
	.head p {
		color: var(--ink-soft);
		font-size: var(--fs--1);
	}
	.retitle {
		display: flex;
		flex-wrap: wrap;
		gap: var(--s-2);
		align-items: baseline;
		font-size: var(--fs-1);
	}
	.retitle .del {
		color: var(--red);
		text-decoration: line-through;
		text-decoration-thickness: 1px;
	}
	.retitle .add {
		color: var(--green);
	}
	@media (width < 60rem) {
		.cols {
			grid-template-columns: minmax(0, 1fr);
		}
		.list {
			position: static;
			max-block-size: 22rem;
		}
	}
</style>
