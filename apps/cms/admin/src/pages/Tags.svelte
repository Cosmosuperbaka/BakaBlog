<script lang="ts">
import { onMount } from 'svelte';
import Feedback from '../components/Feedback.svelte';
import { api } from '../lib/app.ts';
import { tags } from '../lib/catalog.svelte.ts';

const model = tags(api);
onMount(() => {
	void model.list.load();
});
</script>

<Feedback task={model.list} />
<Feedback task={model.action} />
<label>原标签<select name="from" bind:value={model.form.from}>
	<option value="">选择</option>
	{#each model.list.items as item}<option value={item.tag}>{item.tag}（{item.count}）</option>{/each}
</select></label>
<label>新标签<input name="to" bind:value={model.form.to} /></label>
<button disabled={model.action.busy} onclick={() => confirm('目标标签已存在时会合并，确定改名？') && model.rename()}>改名</button>
{#if model.updated !== null}<p>已改动 {model.updated} 篇文章</p>{/if}
