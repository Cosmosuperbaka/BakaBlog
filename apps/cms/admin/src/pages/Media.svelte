<script lang="ts">
import { mediaMimeSchema } from '@bakablog/contract';
import { onMount } from 'svelte';
import Feedback from '../components/Feedback.svelte';
import Pager from '../components/Pager.svelte';
import { api } from '../lib/app.ts';
import { mediaLibrary } from '../lib/media.svelte.ts';

const model = mediaLibrary(api);
const { list, queue } = model;
onMount(() => {
	void list.load();
	return queue.dispose;
});
</script>

<label>上传<input type="file" multiple name="file" accept={mediaMimeSchema.options.join(',')} onchange={({ currentTarget }) => {
	if (currentTarget.files) void queue.enqueue(currentTarget.files);
	currentTarget.value = '';
}} /></label>
{#each queue.items as item (item)}
	<p>{item.file.name} {item.status} <progress value={item.progress}></progress>
		{#if item.status === 'queued' || item.status === 'uploading'}<button onclick={() => item.cancel()}>取消</button>{/if}
		{item.media?.path ?? ''} {item.error?.fields.file ?? item.error?.message ?? ''}
	</p>
{/each}
<button onclick={queue.clear}>清理已结束任务</button>
<form onsubmit={(event) => { event.preventDefault(); void list.apply(); }}>
	<label>文件名<input name="q" bind:value={list.filters.q} /></label>
	<label>引用<select name="usage" bind:value={list.filters.usage}><option value={undefined}>全部</option><option value="unused">未引用</option></select></label>
	<button>筛选</button>
</form>
<Pager {list} />
<Feedback task={model.action} />
<Feedback task={model.usage} />
{#each list.items as item (item.id)}
	<p><a href={item.path} target="_blank" rel="noreferrer">{item.filename}</a> {item.id} {item.path} {item.width} × {item.height} {item.size} 字节
		<button onclick={() => model.inspect(item.id)}>查看引用</button>
		<button disabled={model.action.busy} onclick={() => confirm('删除媒体？') && model.remove(item.id)}>删除</button>
	</p>
	{#if model.selected === item.id && !model.usage.busy && !model.usage.error}
		{#each model.references as reference}
			<p>{reference.kind} {reference.label} {reference.id ?? ''} {reference.trashed ? '（回收站）' : ''}</p>
		{:else}<p>当前内容未引用，历史修订仍可能引用。</p>{/each}
	{/if}
{/each}
