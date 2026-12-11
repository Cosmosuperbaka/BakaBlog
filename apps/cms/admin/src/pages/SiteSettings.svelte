<script lang="ts">
import type { SiteSettings } from '@bakablog/contract';
import { onMount } from 'svelte';
import { slide } from 'svelte/transition';
import MediaPicker from '../components/MediaPicker.svelte';
import { api, describe } from '../lib/api.ts';
import { findMedia, loadMedia } from '../lib/media.svelte.ts';
import { guardLeave, toast } from '../lib/state.svelte.ts';

let site = $state<SiteSettings | null>(null);
let baseline = $state('');
let busy = $state(false);
let picking = $state(false);
const dirty = $derived(site !== null && JSON.stringify(site) !== baseline);
const avatar = $derived(site?.author.avatar ? findMedia(site.author.avatar.mediaId) : undefined);

onMount(() => {
	guardLeave(() => dirty);
	loadMedia().catch(() => {});
	api
		.site()
		.then((result) => {
			site = result;
			baseline = JSON.stringify(result);
		})
		.catch((error) => toast(describe(error), 'error'));
	return () => guardLeave(null);
});

async function submit(event: SubmitEvent) {
	event.preventDefault();
	if (!site) return;
	busy = true;
	try {
		site = await api.updateSite(site);
		baseline = JSON.stringify(site);
		toast('已保存。部署后前台才会更新。');
	} catch (error) {
		toast(describe(error), 'error');
	} finally {
		busy = false;
	}
}
</script>

<div class="page narrow">
	<header class="page-head">
		<h1>站点设置</h1>
		<p class="lede">站名、简介和作者信息。</p>
	</header>

	{#if !site}
		<p class="loading">正在读取…</p>
	{:else}
		<form class="form" onsubmit={submit}>
			<div class="form-row">
				<div class="field">
					<label for="site-title">站名</label>
					<input id="site-title" class="input" bind:value={site.title} required maxlength="40" />
				</div>
				<div class="field">
					<label for="site-subtitle">副题</label>
					<input id="site-subtitle" class="input" bind:value={site.subtitle} maxlength="80" />
				</div>
			</div>
			<div class="field">
				<label for="site-description">站点简介</label>
				<textarea id="site-description" class="input" rows="2" bind:value={site.description} maxlength="200"></textarea>
				<p class="hint">搜索引擎和分享卡片上显示的那句话。</p>
			</div>

			<section class="section">
				<h2>作者</h2>
				<div class="form">
					<div class="author">
						<button type="button" class="avatar" onclick={() => (picking = true)} aria-label="换头像">
							{#if avatar}<img src={avatar.path} alt="" />{:else}<span class="soft small">选头像</span>{/if}
						</button>
						<div class="field">
							<label for="author-name">名字</label>
							<input id="author-name" class="input" bind:value={site.author.name} required maxlength="40" />
						</div>
					</div>
					<div class="field">
						<label for="author-bio">签名</label>
						<textarea id="author-bio" class="input kai" rows="2" bind:value={site.author.bio} maxlength="200"></textarea>
					</div>
					<div class="field">
						<span class="label">个人链接</span>
						<ul class="links">
							{#each site.author.links as link, index}
								<li transition:slide={{ duration: 200 }}>
									<input class="input" bind:value={link.label} placeholder="名称" required maxlength="24" aria-label="链接名称" />
									<input class="input mono" type="url" bind:value={link.url} placeholder="https://" required aria-label="链接地址" />
									<button type="button" class="btn quiet small" aria-label="移除这条链接" onclick={() => site?.author.links.splice(index, 1)}>移除</button>
								</li>
							{/each}
						</ul>
						{#if site.author.links.length < 8}
							<button type="button" class="btn small add" onclick={() => site?.author.links.push({ label: '', url: 'https://' })}>添加链接</button>
						{/if}
					</div>
				</div>
			</section>

			<div class="form-actions">
				<button class="btn primary" disabled={busy || !dirty}>{busy ? '正在保存…' : '保存'}</button>
				{#if dirty}<span class="soft small">有未保存的改动</span>{/if}
			</div>
		</form>
	{/if}
</div>

<MediaPicker
	bind:open={picking}
	onpick={(media) => {
		if (site) site.author.avatar = { mediaId: media.id, alt: site.author.avatar?.alt ?? '' };
	}}
/>

<style>
	.author {
		display: flex;
		gap: 1.2rem;
		align-items: flex-end;
	}
	.author .field {
		flex: 1;
	}
	.avatar {
		width: 4.6rem;
		height: 4.6rem;
		border-radius: 50%;
		overflow: hidden;
		border: 1px solid var(--rule);
		background: var(--paper-sunk);
		flex: none;
		transition: scale var(--fast) var(--ease-out);
	}
	.avatar:hover {
		scale: 1.05;
	}
	.avatar img {
		width: 100%;
		height: 100%;
		object-fit: cover;
	}
	.links {
		display: grid;
		gap: 0.5rem;
	}
	.links li {
		display: grid;
		grid-template-columns: 8rem 1fr auto;
		gap: 0.5rem;
		align-items: center;
	}
	.add {
		justify-self: start;
		margin-top: 0.3rem;
	}
	@media (max-width: 34em) {
		.links li {
			grid-template-columns: 1fr auto;
		}
		.links li input:first-child {
			grid-column: 1 / -1;
		}
	}
</style>
