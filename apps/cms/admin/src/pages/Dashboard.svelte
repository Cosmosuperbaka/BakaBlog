<script lang="ts">
import type { PostSummary, StatsResponse } from '@bakablog/contract';
import { onMount } from 'svelte';
import { api, describe } from '../lib/api.ts';
import { channelNames, formatAgo } from '../lib/format.ts';
import { toast } from '../lib/state.svelte.ts';

let stats = $state<StatsResponse | null>(null);
let recent = $state<PostSummary[]>([]);
let deploying = $state(false);

async function load() {
	try {
		const [nextStats, posts] = await Promise.all([api.stats(), api.posts({ limit: 6 })]);
		stats = nextStats;
		recent = posts.items;
	} catch (error) {
		toast(describe(error), 'error');
	}
}
onMount(load);

async function deploy() {
	deploying = true;
	try {
		const record = await api.deploy();
		toast(
			record.ok ? '已通知前台重建。' : `部署没成功：${record.message}`,
			record.ok ? 'ok' : 'error',
		);
		await load();
	} catch (error) {
		toast(describe(error), 'error');
	} finally {
		deploying = false;
	}
}

const hour = new Date().getHours();
const greeting =
	hour < 5
		? '夜深了'
		: hour < 11
			? '早上好'
			: hour < 14
				? '中午好'
				: hour < 18
					? '下午好'
					: '晚上好';
</script>

<div class="page">
	<header class="page-head">
		<h1>{greeting}</h1>
		<p class="lede">今天想写点什么？</p>
		<div class="actions">
			<a class="btn" href="/notes">记一笔</a>
			<a class="btn primary" href="/posts/new">写文章</a>
		</div>
	</header>

	{#if !stats}
		<p class="loading">正在读取…</p>
	{:else}
		<dl class="figures">
			<div>
				<dt>已发布的文章</dt>
				<dd class="num">{stats.posts.published}</dd>
			</div>
			<div>
				<dt>文章草稿</dt>
				<dd class="num">{stats.posts.draft}</dd>
			</div>
			<div>
				<dt>短记</dt>
				<dd class="num">{stats.notes.published}</dd>
			</div>
			<div>
				<dt>图片</dt>
				<dd class="num">{stats.media}</dd>
			</div>
		</dl>

		<section class="sync" class:pending={stats.pendingDeploy}>
			<div>
				<h2>{stats.pendingDeploy ? '前台还没同步' : '前台是最新的'}</h2>
				<p class="soft small">
					{#if stats.lastDeploy}
						上次部署在 {formatAgo(stats.lastDeploy.createdAt)}，{stats.lastDeploy.ok
							? '已发出'
							: `没成功：${stats.lastDeploy.message}`}
					{:else}
						还没有部署过。
					{/if}
				</p>
			</div>
			{#if stats.pendingDeploy}
				<button class="btn primary" onclick={deploy} disabled={deploying}>
					{deploying ? '正在通知…' : '部署前台'}
				</button>
			{:else}
				<a class="btn quiet" href="/deploy">部署记录</a>
			{/if}
		</section>

		<section class="section">
			<h2>最近动过的文章</h2>
			{#if recent.length === 0}
				<p class="empty">还没有文章。写下第一篇，它会出现在这里。</p>
			{:else}
				<ul class="rows">
					{#each recent as post, i}
						<li style:--i={i} class="stagger">
							<a class="row" href="/posts/{post.id}" data-channel={post.channel}>
								<span class="dot" title={channelNames[post.channel]}></span>
								<span class="grow title">{post.title}</span>
								{#if post.status === 'draft'}<span class="badge draft">草稿</span>{/if}
								<time class="meta" datetime={post.updatedAt}>{formatAgo(post.updatedAt)}</time>
							</a>
						</li>
					{/each}
				</ul>
			{/if}
		</section>
	{/if}
</div>

<style>
	.figures {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(9rem, 1fr));
		margin: 0;
		border-bottom: 1px solid var(--rule);
	}
	.figures div {
		padding: 0.4rem 0 1.4rem;
	}
	.figures dt {
		color: var(--ink-soft);
		font-size: var(--step--1);
		letter-spacing: 0.1em;
	}
	.figures dd {
		margin: 0;
		font-size: var(--step-5);
		font-weight: 300;
		line-height: 1.15;
	}
	.sync {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: space-between;
		gap: 1rem;
		padding: 1.2rem 0;
		border-bottom: 1px solid var(--rule);
	}
	.sync h2 {
		font-size: var(--step-1);
	}
	.sync.pending h2::before {
		content: '';
		display: inline-block;
		width: 0.5em;
		height: 0.5em;
		border-radius: 50%;
		background: var(--life);
		margin-right: 0.5em;
		translate: 0 -0.12em;
		animation: pulse 1.8s ease-in-out infinite;
	}
	@keyframes pulse {
		50% {
			opacity: 0.35;
		}
	}
	.stagger {
		animation: page-in 420ms var(--ease-out) both;
		animation-delay: calc(var(--i) * 45ms + 80ms);
	}
</style>
