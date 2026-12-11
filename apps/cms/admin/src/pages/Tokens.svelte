<script lang="ts">
import {
	type ApiToken,
	MCP_PATH,
	mcpTools,
	type TokenScope,
	tokenScopeSchema,
} from '@bakablog/contract';
import { onMount } from 'svelte';
import { flip } from 'svelte/animate';
import { slide } from 'svelte/transition';
import { api, describe } from '../lib/api.ts';
import { formatAgo, formatDate, scopeNotes } from '../lib/format.ts';
import { confirm, toast } from '../lib/state.svelte.ts';

const scopes = tokenScopeSchema.options;
const toolsOf = (scope: TokenScope) =>
	Object.entries(mcpTools)
		.filter(([, tool]) => tool.scope === scope)
		.map(([name]) => name);
const endpoint = `${location.origin}${MCP_PATH}`;

let items = $state<ApiToken[] | null>(null);
let creating = $state(false);
let name = $state('');
let picked = $state<TokenScope[]>(['content:read', 'content:write', 'media:write']);
let lifetime = $state('90');
let busy = $state(false);
let fresh = $state<{ token: string; name: string } | null>(null);

onMount(async () => {
	try {
		items = (await api.tokens()).items;
	} catch (error) {
		toast(describe(error), 'error');
	}
});

function toggle(scope: TokenScope) {
	picked = picked.includes(scope) ? picked.filter((item) => item !== scope) : [...picked, scope];
}

async function create(event: SubmitEvent) {
	event.preventDefault();
	busy = true;
	try {
		const days = Number(lifetime);
		const created = await api.createToken({
			name,
			scopes: scopes.filter((scope) => picked.includes(scope)),
			expiresAt: days ? new Date(Date.now() + days * 86_400_000).toISOString() : null,
		});
		items = [created.record, ...(items ?? [])];
		fresh = { token: created.token, name: created.record.name };
		creating = false;
		name = '';
	} catch (error) {
		toast(describe(error), 'error');
	} finally {
		busy = false;
	}
}

async function revoke(token: ApiToken) {
	const ok = await confirm({
		title: `吊销「${token.name}」？`,
		body: '用这个令牌的 Agent 和脚本会立刻失效，无法恢复。',
		action: '吊销',
		danger: true,
	});
	if (!ok) return;
	try {
		await api.deleteToken(token.id);
		items = (items ?? []).filter((item) => item.id !== token.id);
	} catch (error) {
		toast(describe(error), 'error');
	}
}

async function copy(text: string) {
	await navigator.clipboard.writeText(text);
	toast('已复制。');
}

const config = $derived(
	JSON.stringify(
		{
			mcpServers: {
				bakablog: {
					type: 'http',
					url: endpoint,
					headers: { Authorization: `Bearer ${fresh?.token ?? '<令牌>'}` },
				},
			},
		},
		null,
		2,
	),
);
const expired = (token: ApiToken) =>
	token.expiresAt !== null && new Date(token.expiresAt) < new Date();
</script>

<div class="page narrow">
	<header class="page-head">
		<h1>令牌与 MCP</h1>
		<p class="lede">给 Agent 和脚本用的通行证。</p>
		<div class="actions">
			<button class="btn primary" onclick={() => (creating = !creating)}>{creating ? '收起' : '新建令牌'}</button>
		</div>
	</header>

	{#if fresh}
		<section class="fresh" transition:slide={{ duration: 280 }}>
			<h2>「{fresh.name}」的令牌</h2>
			<p class="warn">只显示这一次，离开这页就看不到了。现在就复制保存好。</p>
			<div class="copyline">
				<input class="input mono" readonly value={fresh.token} aria-label="令牌" onfocus={(event) => event.currentTarget.select()} />
				<button class="btn" onclick={() => fresh && copy(fresh.token)}>复制</button>
			</div>
			<p class="hint">接入 MCP 客户端时，把下面这段加进它的配置：</p>
			<pre class="mono">{config}</pre>
			<div class="form-actions">
				<button class="btn" onclick={() => copy(config)}>复制配置</button>
				<button class="btn quiet" onclick={() => (fresh = null)}>我保存好了</button>
			</div>
		</section>
	{/if}

	{#if creating}
		<form class="form create" onsubmit={create} transition:slide={{ duration: 280 }}>
			<div class="form-row">
				<div class="field">
					<label for="token-name">名字</label>
					<input id="token-name" class="input" bind:value={name} required maxlength="60" placeholder="比如：写作助手" />
					<p class="hint">会记在它保存的历史版本和触发的部署上。</p>
				</div>
				<div class="field">
					<label for="token-life">有效期</label>
					<select id="token-life" class="input" bind:value={lifetime}>
						<option value="30">30 天</option>
						<option value="90">90 天</option>
						<option value="365">一年</option>
						<option value="0">不过期</option>
					</select>
				</div>
			</div>
			<fieldset>
				<legend class="label">它能做什么</legend>
				{#each scopes as scope}
					<label class="check">
						<input type="checkbox" checked={picked.includes(scope)} onchange={() => toggle(scope)} />
						<span>
							{scopeNotes[scope].name}
							<span class="hint block">{scopeNotes[scope].note}</span>
							<span class="hint block mono tools">{toolsOf(scope).join('　')}</span>
						</span>
					</label>
				{/each}
			</fieldset>
			<p class="hint">想让 Agent 写好就直接上线，要同时勾「写入内容」和「发布与撤回」；只勾写入的话，它交上来的是草稿，由你来发布。</p>
			<div class="form-actions">
				<button class="btn primary" disabled={busy || !name.trim() || picked.length === 0}>{busy ? '正在创建…' : '创建'}</button>
			</div>
		</form>
	{/if}

	<section class="section">
		<h2>已有的令牌</h2>
		{#if !items}
			<p class="loading">正在读取…</p>
		{:else if items.length === 0}
			<p class="empty">还没有令牌。新建一个，Agent 就能通过 MCP 替你发文章。</p>
		{:else}
			<ul class="rows">
				{#each items as token (token.id)}
					<li class="row" animate:flip={{ duration: 280 }}>
						<span class="grow">
							<span class="title">{token.name}　<span class="mono prefix">{token.prefix}…</span></span>
							<span class="meta block">{token.scopes.map((scope) => scopeNotes[scope].name).join('、')}</span>
							<span class="meta block">
								{token.lastUsedAt ? `上次使用在 ${formatAgo(token.lastUsedAt)}` : '还没用过'}，
								{#if token.expiresAt === null}不过期{:else if expired(token)}<span class="bad">已过期</span>{:else}{formatDate(token.expiresAt)} 到期{/if}
							</span>
						</span>
						<button class="btn quiet small danger" onclick={() => revoke(token)}>吊销</button>
					</li>
				{/each}
			</ul>
		{/if}
	</section>

	<section class="section">
		<h2>MCP 端点</h2>
		<p class="hint">Streamable HTTP，用 Bearer 令牌鉴权。客户端只会看到令牌权限范围内的工具。</p>
		<div class="copyline">
			<input class="input mono" readonly value={endpoint} aria-label="MCP 端点地址" onfocus={(event) => event.currentTarget.select()} />
			<button class="btn" onclick={() => copy(endpoint)}>复制</button>
		</div>
	</section>
</div>

<style>
	.fresh {
		border: 1px solid var(--tech);
		border-radius: 10px;
		padding: 1.3rem 1.4rem;
		margin-bottom: 2rem;
		display: grid;
		gap: 0.8rem;
		background: color-mix(in srgb, var(--tech) 6%, transparent);
	}
	.fresh h2 {
		font-size: var(--step-1);
	}
	.warn {
		color: var(--life);
	}
	.copyline {
		display: flex;
		gap: 0.5rem;
	}
	pre {
		background: var(--paper-sunk);
		padding: 0.9rem 1rem;
		border-radius: 8px;
		overflow-x: auto;
		font-size: 0.82rem;
		line-height: 1.6;
		margin: 0;
	}
	.create {
		padding-bottom: 1.6rem;
		border-bottom: 1px solid var(--rule);
	}
	fieldset {
		border: 0;
		padding: 0;
		margin: 0;
		display: grid;
		gap: 0.8rem;
	}
	legend {
		font-size: var(--step--1);
		color: var(--ink-soft);
		letter-spacing: 0.08em;
		margin-bottom: 0.5rem;
		padding: 0;
	}
	.block {
		display: block;
		white-space: normal;
	}
	.tools {
		font-size: 0.74rem;
		opacity: 0.8;
	}
	.prefix {
		font-weight: 400;
		font-size: 0.82rem;
		color: var(--ink-soft);
	}
	.bad {
		color: var(--life);
	}
	.rows .grow {
		display: grid;
	}
</style>
