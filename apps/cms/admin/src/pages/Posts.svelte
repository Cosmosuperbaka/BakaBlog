<script lang="ts">
import type { Channel, PostSummary, PublishStatus } from '@bakablog/contract';
import { api, describe } from '../lib/api.ts';
import { channelNames, formatAgo, formatDate } from '../lib/format.ts';
import { toast } from '../lib/state.svelte.ts';

const pageSize = 30;
let channel = $state<Channel | ''>('');
let status = $state<PublishStatus | ''>('');
let keyword = $state('');
let q = $state('');
let items = $state<PostSummary[]>([]);
let total = $state(0);
let loading = $state(true);

// 输入停顿后才发起搜索。
$effect(() => {
	const next = keyword.trim();
	const timer = setTimeout(() => (q = next), 250);
	return () => clearTimeout(timer);
});

let generation = 0;
async function load(offset: number) {
	const current = ++generation;
	loading = true;
	try {
		const page = await api.posts({
			limit: pageSize,
			offset,
			...(channel && { channel }),
			...(status && { status }),
			...(q && { q }),
		});
		if (current !== generation) return;
		items = offset === 0 ? page.items : [...items, ...page.items];
		total = page.total;
	} catch (error) {
		toast(describe(error), 'error');
	} finally {
		if (current === generation) loading = false;
	}
}
$effect(() => {
	void [channel, status, q];
	load(0);
});

const filtered = $derived(Boolean(channel || status || q));
</script>

<div class="page">
	<header class="page-head">
		<h1>文章</h1>
		<p class="lede">{total ? `共 ${total} 篇` : ''}</p>
		<div class="actions">
			<a class="btn primary" href="/posts/new">写文章</a>
		</div>
	</header>

	<div class="filters">
		<div class="segmented" role="group" aria-label="按栏目筛选">
			<button aria-pressed={channel === ''} onclick={() => (channel = '')}>全部</button>
			<button aria-pressed={channel === 'life'} data-channel="life" onclick={() => (channel = 'life')}>生活</button>
			<button aria-pressed={channel === 'tech'} data-channel="tech" onclick={() => (channel = 'tech')}>技术</button>
		</div>
		<div class="segmented" role="group" aria-label="按状态筛选">
			<button aria-pressed={status === ''} onclick={() => (status = '')}>全部</button>
			<button aria-pressed={status === 'published'} onclick={() => (status = 'published')}>已发布</button>
			<button aria-pressed={status === 'draft'} onclick={() => (status = 'draft')}>草稿</button>
		</div>
		<input class="input search" type="search" placeholder="搜标题、摘要或正文" bind:value={keyword} aria-label="搜索文章" />
	</div>

	{#if items.length === 0 && loading}
		<p class="loading">正在读取…</p>
	{:else if items.length === 0}
		<p class="empty">
			{filtered ? '没有符合条件的文章。换个条件试试。' : '还没有文章。写下第一篇，它会出现在这里。'}
		</p>
	{:else}
		<ul class="rows" class:dim={loading}>
			{#each items as post (post.id)}
				<li>
					<a class="row" href="/posts/{post.id}" data-channel={post.channel}>
						<span class="dot" title={channelNames[post.channel]}></span>
						<span class="grow">
							<span class="title">{post.title}</span>
							{#if post.tags.length}<span class="meta tags">{post.tags.join('、')}</span>{/if}
						</span>
						{#if post.pinned}<span class="badge">置顶</span>{/if}
						{#if post.status === 'draft'}
							<span class="badge draft">草稿</span>
							<time class="meta" datetime={post.updatedAt}>{formatAgo(post.updatedAt)}改</time>
						{:else if post.publishedAt}
							<time class="meta" datetime={post.publishedAt}>{formatDate(post.publishedAt)}</time>
						{/if}
					</a>
				</li>
			{/each}
		</ul>
		{#if items.length < total}
			<p class="more">
				<button class="btn" onclick={() => load(items.length)} disabled={loading}>
					{loading ? '正在读取…' : `再看 ${Math.min(pageSize, total - items.length)} 篇`}
				</button>
			</p>
		{/if}
	{/if}
</div>

<style>
	.filters {
		display: flex;
		flex-wrap: wrap;
		gap: 0.7rem;
		margin-bottom: 1.2rem;
	}
	.search {
		flex: 1 1 12rem;
		width: auto;
		padding-block: 0.3rem;
	}
	.grow {
		display: flex;
		align-items: baseline;
		gap: 0.8rem;
	}
	.tags {
		overflow: hidden;
		text-overflow: ellipsis;
	}
	.rows {
		transition: opacity var(--fast) ease;
	}
	.rows.dim {
		opacity: 0.55;
	}
	.more {
		margin-top: 1.4rem;
		text-align: center;
	}
	@media (max-width: 40em) {
		.tags {
			display: none;
		}
	}
</style>
