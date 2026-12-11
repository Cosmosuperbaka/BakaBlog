<script lang="ts">
import type { DeployRecord, DeploySettings } from '@bakablog/contract';
import { onMount } from 'svelte';
import { flip } from 'svelte/animate';
import { slide } from 'svelte/transition';
import { api, describe } from '../lib/api.ts';
import { formatDateTime } from '../lib/format.ts';
import { toast } from '../lib/state.svelte.ts';

let hookUrl = $state('');
let autoDeploy = $state(false);
let saved = $state<DeploySettings | null>(null);
let records = $state<DeployRecord[] | null>(null);
let pending = $state(false);
let saving = $state(false);
let deploying = $state(false);

const dirty = $derived(
	saved !== null && ((hookUrl.trim() || null) !== saved.hookUrl || autoDeploy !== saved.autoDeploy),
);

async function refresh() {
	const [list, stats] = await Promise.all([api.deploys(), api.stats()]);
	records = list.items;
	pending = stats.pendingDeploy;
}
onMount(async () => {
	try {
		saved = await api.deploySettings();
		hookUrl = saved.hookUrl ?? '';
		autoDeploy = saved.autoDeploy;
		await refresh();
	} catch (error) {
		toast(describe(error), 'error');
	}
});

async function save(event: SubmitEvent) {
	event.preventDefault();
	saving = true;
	try {
		saved = await api.updateDeploySettings({ hookUrl: hookUrl.trim() || null, autoDeploy });
		hookUrl = saved.hookUrl ?? '';
		toast('已保存。');
	} catch (error) {
		toast(describe(error), 'error');
	} finally {
		saving = false;
	}
}

async function deploy() {
	deploying = true;
	try {
		const record = await api.deploy();
		toast(
			record.ok ? '已通知前台重建。' : `部署没成功：${record.message}`,
			record.ok ? 'ok' : 'error',
		);
		await refresh();
	} catch (error) {
		toast(describe(error), 'error');
	} finally {
		deploying = false;
	}
}
</script>

<div class="page narrow">
	<header class="page-head">
		<h1>部署</h1>
		<p class="lede">前台是静态站点，内容变了要重建一次才会更新。</p>
		<div class="actions">
			<button class="btn primary" onclick={deploy} disabled={deploying || !saved?.hookUrl}>
				{deploying ? '正在通知…' : '部署前台'}
			</button>
		</div>
	</header>

	{#if !saved}
		<p class="loading">正在读取…</p>
	{:else}
		{#if pending}
			<p class="notice" transition:slide={{ duration: 240 }}>
				有内容变更还没同步到前台。{saved.hookUrl ? '' : '先填好下面的构建钩子，才能部署。'}
			</p>
		{/if}

		<form class="form" onsubmit={save}>
			<div class="field">
				<label for="hook">构建钩子地址</label>
				<input id="hook" class="input mono" type="url" bind:value={hookUrl} placeholder="https://hooks.example.com/…" autocomplete="off" />
				<p class="hint">
					前台托管平台提供的构建钩子，部署时会向它发一个空的 POST。地址里通常带着凭据，不要外传。
					钩子的来源必须先由运维写进服务端的 <code>CMS_DEPLOY_HOOK_ORIGINS</code>，否则保存会被拒绝。
				</p>
			</div>
			<label class="check">
				<input type="checkbox" bind:checked={autoDeploy} />
				<span>
					发布后自动部署
					<span class="hint block">文章或短记发布、撤回后自动触发。关于页、友链、站点设置的改动需要手动部署。</span>
				</span>
			</label>
			<div class="form-actions">
				<button class="btn" disabled={saving || !dirty}>{saving ? '正在保存…' : '保存设置'}</button>
			</div>
		</form>

		<section class="section">
			<h2>部署记录</h2>
			<p class="hint">成功表示托管平台收下了构建请求，上线时间由平台决定。</p>
			{#if !records}
				<p class="loading">正在读取…</p>
			{:else if records.length === 0}
				<p class="empty">还没有部署过。</p>
			{:else}
				<ul class="rows">
					{#each records as record (record.id)}
						<li class="row" animate:flip={{ duration: 280 }} in:slide={{ duration: 240 }}>
							<span class="badge" class:published={record.ok} class:bad={!record.ok}>{record.ok ? '已发出' : '失败'}</span>
							<span class="grow">
								{record.trigger === 'manual' ? '手动' : '发布后自动'}，{record.actor}
								{#if !record.ok}<span class="meta block">{record.message}</span>{/if}
							</span>
							<time class="meta" datetime={record.createdAt}>{formatDateTime(record.createdAt)}</time>
						</li>
					{/each}
				</ul>
			{/if}
		</section>
	{/if}
</div>

<style>
	.notice {
		border-left: 2px solid var(--life);
		padding: 0.5rem 1rem;
		margin-bottom: 1.6rem;
		background: color-mix(in srgb, var(--life) 7%, transparent);
	}
	.block {
		display: block;
		white-space: normal;
	}
	code {
		font-family: var(--mono);
		font-size: 0.9em;
	}
</style>
