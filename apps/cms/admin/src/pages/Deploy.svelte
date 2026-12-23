<script lang="ts">
import RefreshCw from '@lucide/svelte/icons/refresh-cw';
import { onMount } from 'svelte';
import { deployTrigger } from '../components/activity.ts';
import Feedback from '../components/Feedback.svelte';
import OptionalText from '../components/OptionalText.svelte';
import { trackDirty } from '../components/system/dirty.svelte.ts';
import SaveBar from '../components/system/SaveBar.svelte';
import { fullTime, when } from '../components/time.ts';
import Badge from '../components/ui/Badge.svelte';
import Button from '../components/ui/Button.svelte';
import Checkbox from '../components/ui/Checkbox.svelte';
import Count from '../components/ui/Count.svelte';
import EmptyState from '../components/ui/EmptyState.svelte';
import FormSection from '../components/ui/FormSection.svelte';
import Notice from '../components/ui/Notice.svelte';
import { toast } from '../components/ui/overlays.svelte.ts';
import Panel from '../components/ui/Panel.svelte';
import Skeleton from '../components/ui/Skeleton.svelte';
import Table from '../components/ui/Table.svelte';
import { admin, api } from '../lib/app.ts';
import { deploySettings } from '../lib/settings.svelte.ts';

/** 部署：前台同步到哪儿了、钩子怎么配、每次触发的结果。侧栏的「重新构建前台」用的是同一个模型。 */
const deploy = admin.deploy;
const settings = deploySettings(api);
const tracker = trackDirty(() => settings.form);
const stats = $derived(admin.summary.stats);
const failed = $derived(stats?.lastDeploy?.ok === false ? stats.lastDeploy : null);

onMount(() => {
	void deploy.list.load();
	void settings.load();
	void admin.summary.load();
});

async function trigger() {
	if (!(await deploy.trigger())) return;
	const result = deploy.last;
	if (result)
		toast(
			result.ok ? '平台已接受，正在构建' : `钩子请求失败：${result.message}`,
			result.ok ? 'ok' : 'danger',
		);
}
async function save() {
	if (await settings.save()) await deploy.loadStatus();
}
</script>

<div class="page enter">
	<section class="status" aria-label="同步状态">
		<div class="words" role="status">
			{#if !stats}
				<Skeleton lines={2} />
			{:else if failed}
				<h2 class="appear">上一次构建请求没有成功</h2>
				<p class="appear">{failed.message}</p>
			{:else if stats.pendingChanges}
				<h2 class="appear">有 <span class="latin red"><Count value={stats.pendingChanges} /></span> 处改动未同步到前台</h2>
				<p class="appear">重新构建之后读者才看得到。</p>
			{:else}
				<h2 class="appear">前台已是最新</h2>
				<p class="appear">{stats.lastDeploy ? `上次构建请求在${when(stats.lastDeploy.createdAt)}。` : '还没有构建过。'}</p>
			{/if}
		</div>
		<Button variant="primary" busy={deploy.action.busy} disabled={deploy.hooked === false || tracker.dirty} onclick={trigger}>重新构建前台</Button>
	</section>
	<Feedback task={deploy.action} quiet retry={trigger} />
	{#if deploy.hooked === false}
		<Notice tone="warn" title="还没有配置部署钩子">没有钩子就没法通知平台构建，先在下面填好并保存。</Notice>
	{/if}

	<Feedback task={settings.loading} quiet retry={settings.load} />
	{#if settings.form}
		<FormSection title="部署钩子" description="内容发布后，由它通知托管平台重新构建前台。" disabled={settings.saving.busy}>
			<OptionalText
				name="hookUrl"
				label="钩子地址"
				placeholder="https://"
				hint="托管平台给的构建钩子。它等同于密码，谁拿到都能触发构建；换到新的平台要先让服务端放行那个来源。"
				error={settings.saving.fields.hookUrl}
				bind:value={settings.form.hookUrl}
			/>
			<Checkbox name="autoDeploy" bind:checked={settings.form.autoDeploy} hint="公开内容变化后自动通知平台，定时发布到点后也会触发。">自动构建</Checkbox>
		</FormSection>
		<SaveBar dirty={tracker.dirty} saved={settings.saved} task={settings.saving} onsave={save} onreset={settings.reset} />
	{:else if !settings.loading.error}
		<Panel title="部署钩子"><Skeleton rows={3} /></Panel>
	{/if}

	<Panel title="构建记录" description="记的是钩子的调用结果；构建完成与上线的时间以平台为准。" flush>
		{#snippet actions()}
			<Button variant="ghost" size="sm" icon={RefreshCw} busy={deploy.list.busy} onclick={() => deploy.list.load()}>刷新</Button>
		{/snippet}
		<div class="feedback"><Feedback task={deploy.list} quiet retry={() => deploy.list.load()} /></div>
		{#if deploy.list.items.length}
			<Table caption="构建记录" busy={deploy.list.busy} compact>
				{#snippet head()}
					<tr><th scope="col">结果</th><th scope="col">触发方式</th><th scope="col">触发者</th><th scope="col">说明</th><th scope="col">时间</th></tr>
				{/snippet}
				{#each deploy.list.items as item (item.id)}
					<tr>
						<td class="nowrap">
							<Badge tone={item.ok ? 'ok' : 'danger'}>{item.ok ? '已接受' : '失败'}</Badge>
							{#if item.httpStatus}<span class="latin muted">{item.httpStatus}</span>{/if}
						</td>
						<td class="nowrap">{deployTrigger[item.trigger]}</td>
						<td class="muted">{item.actor}</td>
						<td class={item.ok ? undefined : 'red'}>{item.message}</td>
						<td class="nowrap muted"><time datetime={item.createdAt} title={fullTime(item.createdAt)}>{when(item.createdAt)}</time></td>
					</tr>
				{/each}
			</Table>
		{:else if deploy.list.busy}
			<div class="pad"><Skeleton rows={4} /></div>
		{:else if !deploy.list.error}
			<EmptyState compact title="还没有构建过" description="发布内容或手动构建都会记在这里。" />
		{/if}
	</Panel>
</div>

<style>
	.page {
		display: flex;
		flex-direction: column;
		gap: var(--s-5);
	}
	.status {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: space-between;
		gap: var(--s-4);
		padding: var(--s-5);
		border: var(--rule);
		background-color: var(--paper-hi);
	}
	.words {
		display: grid;
		flex: 1 1 18rem;
		gap: var(--s-1);
		min-inline-size: 0;
	}
	h2 {
		font-size: var(--fs-2);
	}
	.words p {
		color: var(--ink-soft);
		overflow-wrap: anywhere;
	}
	.red {
		color: var(--red);
	}
	.feedback:not(:empty) {
		padding: var(--s-3) var(--s-5) 0;
	}
	.pad {
		padding: var(--s-4) var(--s-5);
	}
</style>
