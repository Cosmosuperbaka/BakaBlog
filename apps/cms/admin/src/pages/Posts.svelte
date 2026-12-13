<script lang="ts">
import { channelNotes, channelSchema, postStatusSchema } from '@bakablog/contract';
import { onMount } from 'svelte';
import Feedback from '../components/Feedback.svelte';
import Pager from '../components/Pager.svelte';
import { editPath, revisionPath } from '../lib/admin.svelte.ts';
import { admin, api } from '../lib/app.ts';
import { posts } from '../lib/posts.svelte.ts';

const trash = admin.route.page === 'trash';
const model = posts(api, trash);
const { list, action } = model;
onMount(() => {
	void list.load();
});
</script>

{#if !trash}<a href={editPath(null)}>写文章</a>{/if}
<form onsubmit={(event) => { event.preventDefault(); void list.apply(); }}>
	<label>栏目<select name="channel" bind:value={list.filters.channel}>
		<option value={undefined}>全部</option>
		{#each channelSchema.options as key}<option value={key}>{channelNotes[key].name}</option>{/each}
	</select></label>
	<label>状态<select name="status" bind:value={list.filters.status}>
		<option value={undefined}>全部</option>
		{#each postStatusSchema.options as status}<option>{status}</option>{/each}
	</select></label>
	<label>标签<input name="tag" bind:value={list.filters.tag} /></label>
	<label>搜索<input name="q" bind:value={list.filters.q} /></label>
	<button>筛选</button>
</form>
<Pager {list} />
<Feedback task={action} />
{#each list.items as item (item.id)}
	<fieldset disabled={action.busy}>
		{item.title} {item.id} {item.status} {channelNotes[item.channel].name} {item.tags.join('、')}
		{#if trash}
			{item.deletedAt}
			<button onclick={() => model.restore(item.id)}>恢复为草稿</button>
			<button onclick={() => confirm('永久删除文章和全部修订？') && model.purge(item.id)}>彻底删除</button>
		{:else}
			<a href={editPath(item.id)}>编辑</a>
			<a href={revisionPath(item.id)}>修订记录</a>
			<button onclick={() => confirm('移入回收站？') && model.remove(item.id)}>移入回收站</button>
		{/if}
	</fieldset>
{/each}
