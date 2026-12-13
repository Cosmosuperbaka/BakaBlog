<script lang="ts">
import type { StatsResponse } from '@bakablog/contract';
import RefreshCw from '@lucide/svelte/icons/refresh-cw';
import { onMount } from 'svelte';
import { deployTrigger } from '../components/activity.ts';
import Feedback from '../components/Feedback.svelte';
import { fullTime, when } from '../components/time.ts';
import Badge from '../components/ui/Badge.svelte';
import Button from '../components/ui/Button.svelte';
import EmptyState from '../components/ui/EmptyState.svelte';
import Notice from '../components/ui/Notice.svelte';
import { toast } from '../components/ui/overlays.svelte.ts';
import Panel from '../components/ui/Panel.svelte';
import SealButton from '../components/ui/SealButton.svelte';
import Skeleton from '../components/ui/Skeleton.svelte';
import Table from '../components/ui/Table.svelte';
import { paths } from '../lib/admin.svelte.ts';
import { api } from '../lib/app.ts';
import { deployments } from '../lib/operations.svelte.ts';

const model = deployments(api);
let stats = $state.raw<StatsResponse | null>(null);
let hooked = $state<boolean | null>(null);
let stamped = $state(false);

// 前台是否已同步、钩子配了没有：和部署记录同时读，读不到也不影响记录本身。
async function loadStatus() {
	[stats, hooked] = await Promise.all([
		api.stats(),
		api.deploySettingsGet().then((settings) => !!settings.hookUrl),
	]).catch(() => [null, null] as const);
}

onMount(() => {
	void model.list.load();
	void loadStatus();
	return model.dispose;
});

async function trigger() {
	stamped = false;
	await model.trigger();
	await loadStatus();
	const result = model.last;
	if (!result) return;
	stamped = result.ok;
	toast(
		result.ok ? '平台已接受部署请求' : `钩子请求失败：${result.message}`,
		result.ok ? 'ok' : 'danger',
	);
}

const sync = $derived.by(() => {
	if (!stats) return null;
	if (stats.lastDeploy && !stats.lastDeploy.ok)
		return { tone: 'danger' as const, title: '上一次部署没有成功', note: stats.lastDeploy.message };
	if (stats.pendingDeploy)
		return {
			tone: 'warn' as const,
			title: '前台还没有同步最近的改动',
			note: '部署之后读者才看得到。',
		};
	return {
		tone: 'ok' as const,
		title: '前台是最新的',
		note: stats.lastDeploy ? '最近一次部署平台已接受。' : '还没有部署过。',
	};
});
</script>

<div class="page">
	<Panel>
		<div class="status">
			<div class="words">
				{#if sync}
					<Badge tone={sync.tone} dot>{sync.tone === 'ok' ? '同步' : sync.tone === 'warn' ? '待部署' : '失败'}</Badge>
					<h2 class="headline">{sync.title}</h2>
					<p class="note">{sync.note}</p>
				{:else}
					<Skeleton lines={2} />
				{/if}
			</div>
			<SealButton busy={model.action.busy} {stamped} disabled={hooked === false} onclick={trigger}>部署</SealButton>
		</div>
		{#if model.action.busy}
			<p class="progress" role="status">正在通知部署平台，记录每两秒刷新一次。</p>
		{/if}
		<Feedback task={model.action} quiet retry={trigger} />
		{#if hooked === false}
			<div class="gap">
				<Notice tone="warn" title="还没有配置部署钩子">
					<p>没有钩子，发布内容不会触发重建，也无法手动部署。<a href={paths.deploySettings}>去部署设置</a></p>
				</Notice>
			</div>
		{/if}
	</Panel>

	<Panel title="部署记录" description="记录的是钩子的调用结果；平台构建完成与上线的时间以平台为准。" flush>
		{#snippet actions()}
			<Button variant="ghost" size="sm" icon={RefreshCw} busy={model.list.busy} onclick={() => model.list.load()}>刷新</Button>
		{/snippet}
		<div class="feedback"><Feedback task={model.list} quiet retry={() => model.list.load()} /></div>
		{#if model.list.items.length}
			<Table caption="部署记录" busy={model.list.busy}>
				{#snippet head()}
					<tr><th>结果</th><th>触发方式</th><th>触发者</th><th>说明</th><th class="num">时间</th></tr>
				{/snippet}
				{#each model.list.items as item (item.id)}
					<tr>
						<td class="nowrap">
							<Badge tone={item.ok ? 'ok' : 'danger'} dot>{item.ok ? '已接受' : '失败'}</Badge>
							{#if item.httpStatus}<span class="http">HTTP {item.httpStatus}</span>{/if}
						</td>
						<td class="nowrap">{deployTrigger[item.trigger]}</td>
						<td class="muted">{item.actor}</td>
						<td class={item.ok ? undefined : 'fail'}>{item.message}</td>
						<td class="num nowrap muted"><time datetime={item.createdAt} title={fullTime(item.createdAt)}>{when(item.createdAt)}</time></td>
					</tr>
				{/each}
			</Table>
		{:else if model.list.busy || !model.list.error}
			{#if model.list.busy}<div class="loading"><Skeleton rows={4} /></div>{:else}
				<EmptyState title="还没有部署过" description="配好部署钩子后，发布内容或手动部署都会记在这里。" />
			{/if}
		{/if}
	</Panel>
</div>

<style>
	.page {
		display: grid;
		gap: var(--s-5);
		max-inline-size: 64rem;
	}
	.status {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: var(--s-5);
	}
	.words {
		display: grid;
		gap: var(--s-2);
		justify-items: start;
		min-inline-size: 0;
		flex: 1;
	}
	.headline {
		font-size: var(--fs-2);
	}
	.note,
	.progress {
		margin: 0;
		color: var(--ink-soft);
		overflow-wrap: anywhere;
	}
	.progress {
		margin-block-start: var(--s-3);
		font-size: var(--fs--1);
	}
	.gap {
		margin-block-start: var(--s-4);
	}
	.feedback:not(:empty) {
		padding: var(--s-3) var(--s-5) 0;
	}
	.loading {
		padding: var(--s-4) var(--s-5);
	}
	.http {
		margin-inline-start: 0.5rem;
		color: var(--ink-soft);
		font-size: var(--fs--1);
		font-variant-numeric: tabular-nums;
	}
	.fail {
		color: var(--cinnabar);
	}
	p {
		margin: 0;
	}
</style>
