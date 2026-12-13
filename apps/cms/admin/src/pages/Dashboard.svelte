<script lang="ts">
import { onMount } from 'svelte';
import Feedback from '../components/Feedback.svelte';
import { admin, api } from '../lib/app.ts';
import { dashboard } from '../lib/operations.svelte.ts';

const model = dashboard(api, admin.badge);
onMount(() => {
	void model.load();
});
</script>

<Feedback task={model.task} />
<p>待审核：{model.badge.count ?? '…'}</p>
{#if model.stats}
	{@const stats = model.stats}
	<p>文章：草稿 {stats.posts.draft}，已发布 {stats.posts.published}，定时 {stats.posts.scheduled}，回收站 {stats.posts.trashed}，字数 {stats.words}</p>
	<p>短记：草稿 {stats.notes.draft}，已发布 {stats.notes.published}。相册：草稿 {stats.albums.draft}，已发布 {stats.albums.published}</p>
	<p>作品 {stats.projects}，页面 {stats.pages}，媒体 {stats.media}（{stats.mediaBytes} 字节）</p>
	<details><summary>写作日历</summary>{#each stats.days as day}<p>{day.date} 文章 {day.posts} 短记 {day.notes}</p>{/each}</details>
	<h2>最近部署{stats.pendingDeploy ? '（有未同步内容）' : ''}</h2>
	{#each model.deploys as item}<p>{item.createdAt} {item.actor} {item.message}</p>{/each}
	<h2>最近操作</h2>
	{#each model.activity as item}<p>{item.createdAt} {item.actor} {item.action} {item.subject}</p>{/each}
{/if}
<button onclick={model.load}>刷新</button>
