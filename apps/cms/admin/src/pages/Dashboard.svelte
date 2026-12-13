<script lang="ts">
import ChevronRight from '@lucide/svelte/icons/chevron-right';
import RefreshCw from '@lucide/svelte/icons/refresh-cw';
import { onMount } from 'svelte';
import { actionLabel, actionTone, deployTrigger } from '../components/activity.ts';
import Calendar from '../components/dashboard/Calendar.svelte';
import Season from '../components/dashboard/Season.svelte';
import Stat from '../components/dashboard/Stat.svelte';
import Feedback from '../components/Feedback.svelte';
import { bytes, fullTime, when } from '../components/time.ts';
import Badge from '../components/ui/Badge.svelte';
import Button from '../components/ui/Button.svelte';
import EmptyState from '../components/ui/EmptyState.svelte';
import List from '../components/ui/List.svelte';
import ListRow from '../components/ui/ListRow.svelte';
import Panel from '../components/ui/Panel.svelte';
import Skeleton from '../components/ui/Skeleton.svelte';
import { paths } from '../lib/admin.svelte.ts';
import { admin, api } from '../lib/app.ts';
import { dashboard } from '../lib/operations.svelte.ts';

const model = dashboard(api, admin.badge);
onMount(() => {
	void model.load();
});

/** 「现在需要我处理什么」：按轻重排，没有就不列。 */
const todos = $derived.by(() => {
	const stats = model.stats;
	const pending = model.badge.count ?? 0;
	const list: {
		href: string;
		title: string;
		note: string;
		tone: 'danger' | 'warn' | 'info';
		mark: string;
	}[] = [];
	if (pending > 0)
		list.push({
			href: paths.comments,
			title: `${pending} 条留言等待审核`,
			note: '审核通过后才会出现在前台',
			tone: 'danger',
			mark: '审',
		});
	if (stats?.lastDeploy && !stats.lastDeploy.ok)
		list.push({
			href: paths.deploy,
			title: '上一次部署没有成功',
			note: stats.lastDeploy.message,
			tone: 'danger',
			mark: '败',
		});
	if (stats?.pendingDeploy)
		list.push({
			href: paths.deploy,
			title: '前台还没有同步最近的改动',
			note: '部署之后读者才看得到',
			tone: 'warn',
			mark: '新',
		});
	if (stats && stats.posts.scheduled > 0)
		list.push({
			href: paths.posts,
			title: `${stats.posts.scheduled} 篇文章定时发布中`,
			note: '到点会自动发布',
			tone: 'info',
			mark: '时',
		});
	if (stats && stats.posts.draft > 0)
		list.push({
			href: paths.posts,
			title: `${stats.posts.draft} 篇草稿`,
			note: '还没写完的都在这里',
			tone: 'info',
			mark: '稿',
		});
	return list;
});
</script>

<div class="dashboard">
	<div class="head">
		<Season />
		<Button variant="ghost" size="sm" icon={RefreshCw} busy={model.task.busy} onclick={model.load}>刷新</Button>
	</div>
	<Feedback task={model.task} quiet retry={model.load} />

	{#if !model.stats}
		{#if model.task.busy || !model.task.error}<Panel><Skeleton rows={4} /></Panel>{/if}
	{:else}
		{@const stats = model.stats}
		<div class="top">
			<Panel title="待办" description="现在需要处理的事" flush>
				{#if todos.length}
					<List label="待办">
						{#each todos as todo (todo.title)}
							<ListRow title={todo.title} href={todo.href}>
								{#snippet leading()}<span class={['mark', todo.tone]} aria-hidden="true">{todo.mark}</span>{/snippet}
								{#snippet meta()}{todo.note}{/snippet}
								{#snippet trailing()}<ChevronRight size={16} strokeWidth={1.6} aria-hidden="true" />{/snippet}
							</ListRow>
						{/each}
					</List>
				{:else}
					<EmptyState compact title="庭中无事" description="没有待审的留言，前台也是最新的。" />
				{/if}
			</Panel>
			<div class="stats">
				<Stat label="已发布文章" value={stats.posts.published} href={paths.posts}>
					草稿 {stats.posts.draft} · 定时 {stats.posts.scheduled}{#if stats.posts.trashed} · 回收站 {stats.posts.trashed}{/if}
				</Stat>
				<Stat label="已发布字数" value={stats.words} />
				<Stat label="短记" value={stats.notes.published} href={paths.notes}>草稿 {stats.notes.draft}</Stat>
				<Stat label="相册" value={stats.albums.published} href={paths.albums}>草稿 {stats.albums.draft}</Stat>
				<Stat label="作品与页面" value={stats.projects + stats.pages}>作品 {stats.projects} · 页面 {stats.pages}</Stat>
				<Stat label="媒体" value={stats.media} href={paths.library}>共 {bytes(stats.mediaBytes)}</Stat>
			</div>
		</div>

		<Panel title="写作日历">
			<Calendar days={stats.days} />
		</Panel>

		<div class="pair">
			<Panel title="最近部署" flush>
				{#snippet actions()}<Button variant="ghost" size="sm" href={paths.deploy}>全部</Button>{/snippet}
				{#if model.deploys.length}
					<List label="最近部署">
						{#each model.deploys as item (item.id)}
							<ListRow title={item.message}>
								{#snippet leading()}<Badge tone={item.ok ? 'ok' : 'danger'} dot>{item.ok ? '成功' : '失败'}</Badge>{/snippet}
								{#snippet meta()}<span>{deployTrigger[item.trigger]}</span><span>{item.actor}</span>{#if item.httpStatus}<span class="num">HTTP {item.httpStatus}</span>{/if}{/snippet}
								{#snippet trailing()}<time datetime={item.createdAt} title={fullTime(item.createdAt)}>{when(item.createdAt)}</time>{/snippet}
							</ListRow>
						{/each}
					</List>
				{:else}
					<EmptyState compact title="还没有部署过" description="配置好部署钩子后，发布内容或手动部署都会记在这里。" />
				{/if}
			</Panel>
			<Panel title="最近操作" flush>
				{#snippet actions()}<Button variant="ghost" size="sm" href={paths.activity}>全部</Button>{/snippet}
				{#if model.activity.length}
					<List label="最近操作">
						{#each model.activity as item (item.id)}
							<ListRow>
								<p class={['act', actionTone(item.action)]}>
									<span class="actor">{item.actor}</span>{actionLabel[item.action]}{#if item.subject}<span class="subject">「{item.subject}」</span>{/if}
								</p>
								{#snippet trailing()}<time datetime={item.createdAt} title={fullTime(item.createdAt)}>{when(item.createdAt)}</time>{/snippet}
							</ListRow>
						{/each}
					</List>
				{:else}
					<EmptyState compact title="还没有操作记录" description="写作、审核、设置的每一次改动都会记在这里。" />
				{/if}
			</Panel>
		</div>
	{/if}
</div>

<style>
	.dashboard {
		display: grid;
		gap: var(--s-5);
	}
	.head {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: var(--s-4);
		padding-block-end: var(--s-2);
	}
	.top {
		display: grid;
		grid-template-columns: minmax(0, 5fr) minmax(0, 6fr);
		gap: var(--s-5);
		align-items: start;
	}
	.stats {
		display: grid;
		grid-template-columns: repeat(3, minmax(0, 1fr));
		gap: var(--s-3);
	}
	.pair {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(22rem, 1fr));
		gap: var(--s-5);
		align-items: start;
	}
	.mark {
		display: grid;
		place-items: center;
		inline-size: 1.75rem;
		block-size: 1.75rem;
		border-radius: var(--r-ctl);
		font-family: var(--f-kai);
		font-size: var(--fs--1);
	}
	.mark.danger {
		background-color: var(--tint-danger);
		color: var(--cinnabar);
	}
	.mark.warn {
		background-color: var(--tint-warn);
		color: var(--warn);
	}
	.mark.info {
		background-color: var(--tint-info);
		color: var(--ultramarine);
	}
	.act {
		margin: 0;
		overflow-wrap: anywhere;
	}
	.actor {
		margin-inline-end: 0.35em;
		color: var(--ink-soft);
	}
	.act.danger {
		color: var(--cinnabar);
	}
	.subject {
		color: var(--ink);
	}
	time {
		color: var(--ink-soft);
		font-size: var(--fs--1);
		white-space: nowrap;
	}
	@media (width < 72rem) {
		.top {
			grid-template-columns: minmax(0, 1fr);
		}
	}
	@media (width < 36rem) {
		.stats {
			grid-template-columns: repeat(2, minmax(0, 1fr));
		}
	}
</style>
