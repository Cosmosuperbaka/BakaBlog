<script lang="ts">
import { type ApiToken, mcpTools } from '@bakablog/contract';
import KeyRound from '@lucide/svelte/icons/key-round';
import Plus from '@lucide/svelte/icons/plus';
import { onMount } from 'svelte';
import Feedback from '../components/Feedback.svelte';
import { fullTime, when } from '../components/time.ts';
import { titles } from '../components/titles.ts';
import CreateDialog from '../components/tokens/CreateDialog.svelte';
import McpGuide from '../components/tokens/McpGuide.svelte';
import { scopeInfo } from '../components/tokens/scopes.ts';
import Badge from '../components/ui/Badge.svelte';
import Button from '../components/ui/Button.svelte';
import CopyButton from '../components/ui/CopyButton.svelte';
import EmptyState from '../components/ui/EmptyState.svelte';
import { fold, leave } from '../components/ui/motion.ts';
import { ask, toast } from '../components/ui/overlays.svelte.ts';
import Panel from '../components/ui/Panel.svelte';
import Skeleton from '../components/ui/Skeleton.svelte';
import Table from '../components/ui/Table.svelte';
import { api } from '../lib/app.ts';
import { tokens } from '../lib/settings.svelte.ts';

const model = tokens(api);
let creating = $state(false);
/** 刚创建的令牌里有 Agent 用得上的权限，接入说明就直接填好它。 */
const forAgent = $derived(
	Object.values(mcpTools).some((tool) => model.created?.record.scopes.includes(tool.scope))
		? model.created?.token
		: undefined,
);

onMount(() => {
	void model.list.load();
	return model.dismiss;
});

// 创建成功后令牌值出现，对话框随之让位。
$effect(() => {
	if (model.created) creating = false;
});

function expiry(item: ApiToken, now = Date.now()) {
	if (!item.expiresAt) return { text: '长期有效', tone: undefined };
	const left = new Date(item.expiresAt).getTime() - now;
	if (left <= 0) return { text: '已过期', tone: 'danger' as const };
	const days = Math.ceil(left / 86400000);
	if (days <= 7) return { text: `${days} 天后到期`, tone: 'warn' as const };
	return { text: fullTime(item.expiresAt).split(' ')[0] ?? '', tone: undefined };
}

async function revoke(item: ApiToken) {
	const waiting = await model.waiting(item.name);
	if (!waiting) return;
	const confirmed = await ask({
		title: `吊销「${item.name}」？`,
		message: `使用这枚令牌的 Agent 或脚本会立刻失去访问权限，且无法恢复；之后要用只能新建。${waiting.length ? `由它定时的${titles(waiting)}仍会按时发布，不想发的先去取消定时。` : ''}`,
		confirm: '吊销',
		danger: true,
	});
	if (!confirmed) return;
	if (await model.remove(item.id)) toast(`已吊销「${item.name}」`);
}
</script>

<div class="page enter">
	{#if model.created}
		<section class="secret" aria-labelledby="secret-title" data-own-motion transition:fold>
			<header>
				<KeyRound size={18} strokeWidth={1.6} aria-hidden="true" />
				<h2 id="secret-title">令牌已创建</h2>
				<Badge tone="warn">只显示这一次</Badge>
			</header>
			<p>{forAgent ? '下面「接入 MCP」里的命令和配置已经填好了它，复制就能用。' : ''}关掉这里就再也看不到这串值了，丢了只能吊销重建。</p>
			<div class="value">
				<input class="token" readonly value={model.created.token} aria-label="新令牌的值" onfocus={(event) => event.currentTarget.select()} />
				<CopyButton text={model.created.token} size="md" variant="primary" />
			</div>
			<div class="after"><Button onclick={model.dismiss}>我已保存好，关闭</Button></div>
		</section>
	{/if}

	{#if !creating}<Feedback task={model.action} quiet />{/if}
	<Panel title="令牌" description="每枚令牌只有创建时选的权限；Agent 做的事会记在操作记录里。" flush>
		{#snippet actions()}
			<Button variant="primary" size="sm" icon={Plus} onclick={() => (creating = true)}>新建令牌</Button>
		{/snippet}
		<div class="feedback"><Feedback task={model.list} quiet retry={() => model.list.load()} /></div>
		{#if model.list.items.length}
			<Table caption="令牌列表" busy={model.list.busy}>
				{#snippet head()}
					<tr><th>名称</th><th>权限范围</th><th>到期</th><th>最近使用</th><th class="actions"><span class="sr-only">操作</span></th></tr>
				{/snippet}
				{#each model.list.items as item (item.id)}
					{@const until = expiry(item)}
					<tr out:leave>
						<td>
							<div class="name">{item.name}</div>
							<code class="prefix">{item.prefix}…</code>
						</td>
						<td>
							<ul class="scopes">
								{#each item.scopes as scope (scope)}<li><Badge>{scopeInfo[scope].label}</Badge></li>{/each}
							</ul>
						</td>
						<td class="nowrap">
							{#if until.tone}<Badge tone={until.tone}>{until.text}</Badge>{:else}<span class={item.expiresAt ? undefined : 'muted'}>{until.text}</span>{/if}
						</td>
						<td class="nowrap muted">
							{#if item.lastUsedAt}<time datetime={item.lastUsedAt} title={fullTime(item.lastUsedAt)}>{when(item.lastUsedAt)}</time>{:else}从未使用{/if}
						</td>
						<td class="actions">
							<Button variant="ghost" size="sm" danger disabled={model.action.busy} onclick={() => revoke(item)}>吊销</Button>
						</td>
					</tr>
				{/each}
			</Table>
		{:else if model.list.busy}
			<div class="loading"><Skeleton rows={3} /></div>
		{:else if !model.list.error}
			<EmptyState title="还没有令牌" description="新建一枚，就能让 Agent 通过 MCP 来这里写文章。">
				{#snippet actions()}<Button variant="primary" icon={Plus} onclick={() => (creating = true)}>新建令牌</Button>{/snippet}
			</EmptyState>
		{/if}
	</Panel>

	<McpGuide token={forAgent} />
</div>

<CreateDialog bind:open={creating} {model} />

<style>
	.page {
		display: flex;
		flex-direction: column;
		gap: var(--s-5);
	}
	.secret {
		display: grid;
		gap: var(--s-3);
		padding: var(--s-5);
		border: 1px solid var(--line);
		border-inline-start: 3px solid var(--ochre);
		background-color: var(--paper-hi);
	}
	.secret header {
		display: flex;
		align-items: center;
		gap: var(--s-2);
	}
	.secret h2 {
		font-size: var(--fs-1);
	}
	.secret p {
		margin: 0;
		color: var(--ink-soft);
	}
	.value {
		display: flex;
		align-items: center;
		gap: var(--s-3);
	}
	.token {
		flex: 1;
		min-inline-size: 0;
		block-size: var(--ctl-h);
		padding-inline: var(--ctl-px);
		border: 1px solid var(--ink);
		background-color: var(--paper-lo);
		color: var(--ink);
		font-family: var(--f-mono);
		font-size: var(--fs--1);
	}
	.token:focus-visible {
		outline: 2px solid var(--ink-soft);
		outline-offset: 1px;
	}
	.after {
		display: flex;
		justify-content: flex-end;
	}
	.feedback:not(:empty) {
		padding: var(--s-3) var(--s-5) 0;
	}
	.loading {
		padding: var(--s-4) var(--s-5);
	}
	.name {
		color: var(--ink);
	}
	.prefix {
		color: var(--ink-soft);
		font-family: var(--f-mono);
		font-size: var(--fs--2);
	}
	.scopes {
		display: flex;
		flex-wrap: wrap;
		gap: 0.25rem;
		margin: 0;
		padding: 0;
		list-style: none;
	}
</style>
