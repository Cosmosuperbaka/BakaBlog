<script lang="ts">
import { commentStatusSchema } from '@bakablog/contract';
import { onMount } from 'svelte';
import Feedback from '../components/Feedback.svelte';
import Pager from '../components/Pager.svelte';
import { admin, api } from '../lib/app.ts';
import { comments } from '../lib/comments.svelte.ts';

const model = comments(api, admin.badge);
const { list, action } = model;
const warning = '删除留言时会连同其回复一起删除，确定继续？';
onMount(() => {
	void list.load();
	if (!admin.badge.task.busy) void admin.badge.load();
});
</script>

<form onsubmit={(event) => { event.preventDefault(); void model.apply(); }}>
	<label>状态<select name="status" bind:value={list.filters.status}>
		<option value={undefined}>全部</option>
		{#each commentStatusSchema.options as status}<option>{status}</option>{/each}
	</select></label>
	<label>所属<select bind:value={model.owner}>
		<option value="all">全部</option><option value="guestbook">留言板</option><option value="post">指定文章</option>
	</select></label>
	{#if model.owner === 'post'}<label>文章 ID<input name="postId" required bind:value={model.postId} /></label>{/if}
	<button>筛选</button>
</form>
<Feedback task={action} />
{#if model.result}<p role="status">{{ deleted: '实际删除（含回复）', approved: '批准', spam: '标为垃圾' }[model.result.kind]} {model.result.count} 条</p>{/if}
<fieldset disabled={action.busy || list.busy}>
	<Pager {list} go={model.go} />
	<button onclick={() => model.selectAll(true)}>全选本页</button>
	<button onclick={() => model.selectAll(false)}>清空选择</button>
	<button disabled={!model.selected.length} onclick={model.approve}>批量批准</button>
	<button disabled={!model.selected.length} onclick={() => confirm(warning) && model.remove()}>批量删除（含回复）</button>
	{#each list.items as item (item.id)}
		<article>
			<label><input type="checkbox" value={item.id} bind:group={model.selected} />{item.nickname} {item.website ?? ''} {item.isOwner ? '站主' : ''}</label>
			<p>{item.id} {item.status} {item.createdAt} {item.postId ?? '留言板'} {item.parentId ? `回复 ${item.parentId}` : ''}</p>
			<pre>{item.body}</pre>
			<button onclick={() => model.moderate(item.id, 'approved')}>批准</button>
			<button onclick={() => model.moderate(item.id, 'spam')}>标垃圾</button>
			<button onclick={() => model.moderate(item.id, 'pending')}>退回待审</button>
			<button onclick={() => confirm(warning) && model.remove(item.id)}>删除（含回复）</button>
			{#if item.status === 'pending' && !item.isOwner}
				<button onclick={() => confirm('将同一来源的所有待审留言标为垃圾？') && model.spamSource(item.id)}>同来源标垃圾</button>
			{:else if item.status === 'approved'}
				<button onclick={() => model.startReply(item.id)}>站主回复</button>
				{#if model.replyTo === item.id}
					<label>回复<textarea name="body" bind:value={model.body}></textarea></label>
					<button onclick={model.reply}>发送</button><button onclick={() => model.startReply(null)}>取消</button>
				{/if}
			{/if}
		</article>
	{/each}
</fieldset>
