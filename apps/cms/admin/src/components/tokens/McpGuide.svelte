<script lang="ts">
import { MCP_PATH, mcpTools } from '@bakablog/contract';
import { at } from '../../lib/base.ts';
import CopyButton from '../ui/CopyButton.svelte';
import Panel from '../ui/Panel.svelte';
import { scopeInfo } from './scopes.ts';

/** MCP 的接入说明：地址由这个页面自己的地址拼出。token 是刚创建、还显示着的那一枚，平时写成占位符。 */
let { token }: { token: string | undefined } = $props();
const endpoint = location.origin + at(MCP_PATH);
const header = $derived(`Bearer ${token ?? '<令牌>'}`);
const command = $derived(
	`claude mcp add --transport http bakablog ${endpoint} --header "Authorization: ${header}"`,
);
const config = $derived(
	JSON.stringify(
		{
			mcpServers: {
				bakablog: { type: 'http', url: endpoint, headers: { Authorization: header } },
			},
		},
		null,
		2,
	),
);
const tools = Object.entries(mcpTools).map(([name, tool]) => ({
	name,
	title: tool.title,
	scope: tool.scope,
	description: tool.description,
}));
</script>

<Panel title="接入 MCP" description="让 Agent 用令牌读写博客：先读写作约定，再建草稿、配图、发布。">
	<div class="guide">
		<div class="block">
			<div class="head"><span class="ui-label">服务地址</span><CopyButton text={endpoint} /></div>
			<code class="code one">{endpoint}</code>
			<p class="note">Streamable HTTP，每次请求都带上令牌；令牌没有的权限，对应的工具不会出现在 Agent 的工具列表里。</p>
		</div>
		<div class="block">
			<div class="head"><span class="ui-label">Claude Code</span><CopyButton text={command} /></div>
			<code class="code">{command}</code>
		</div>
		<div class="block">
			<div class="head"><span class="ui-label">其他客户端的配置</span><CopyButton text={config} /></div>
			<pre class="code">{config}</pre>
			<p class="note">
				{#if token}
					已经填好刚创建的令牌，请直接配进客户端，不要发在聊天里。
				{:else}
					把 <code>&lt;令牌&gt;</code> 换成创建令牌时显示的那串值；新建一枚，这里会自动填好。
				{/if}
			</p>
			<p class="note">客户端报 OAuth 或注册出错，多半是令牌抄错了、已经到期或被吊销，先看看上面的列表。</p>
		</div>
		<details class="tools">
			<summary>可用的工具（{tools.length}）</summary>
			<ul>
				{#each tools as tool (tool.name)}
					<li>
						<span class="name">{tool.title}<code>{tool.name}</code></span>
						<span class="scope">{scopeInfo[tool.scope].label}</span>
						<span class="desc">{tool.description}</span>
					</li>
				{/each}
			</ul>
		</details>
	</div>
</Panel>

<style>
	.guide {
		display: grid;
		gap: var(--s-5);
	}
	.block {
		display: grid;
		gap: var(--s-2);
		min-inline-size: 0;
	}
	.head {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: var(--s-3);
	}
	.code {
		display: block;
		margin: 0;
		padding: var(--s-3);
		overflow-x: auto;
		border: 1px solid var(--line);
		background-color: var(--paper-lo);
		font-family: var(--f-mono);
		font-size: var(--fs--1);
		line-height: 1.7;
		white-space: pre;
	}
	.note {
		margin: 0;
		color: var(--ink-soft);
		font-size: var(--fs--1);
	}
	.note code {
		font-family: var(--f-mono);
	}
	.tools summary {
		cursor: pointer;
		color: var(--ink);
		padding-block: var(--s-1);
	}
	.tools summary:focus-visible {
		outline: 2px solid var(--ink-soft);
		outline-offset: 2px;
	}
	.tools ul {
		display: grid;
		margin: var(--s-2) 0 0;
		padding: 0;
		list-style: none;
	}
	.tools li {
		display: grid;
		grid-template-columns: minmax(10rem, 14rem) 7rem minmax(0, 1fr);
		gap: var(--s-3);
		align-items: baseline;
		padding-block: var(--s-2);
		border-block-start: 1px solid var(--line);
		font-size: var(--fs--1);
	}
	.name code {
		display: block;
		color: var(--ink-soft);
		font-family: var(--f-mono);
		font-size: var(--fs--2);
		overflow-wrap: anywhere;
	}
	.scope {
		color: var(--ink-soft);
	}
	.desc {
		color: var(--ink);
		overflow-wrap: anywhere;
	}
	@media (width < 48rem) {
		.tools li {
			grid-template-columns: minmax(0, 1fr);
			gap: 0.1rem;
		}
	}
</style>
