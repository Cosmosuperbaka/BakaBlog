<script lang="ts">
import { onMount } from 'svelte';
import Body from '../components/Body.svelte';
import Feedback from '../components/Feedback.svelte';
import { api } from '../lib/app.ts';
import { writingGuide } from '../lib/settings.svelte.ts';

const model = writingGuide(api);
onMount(() => {
	void model.load();
});
</script>

<Feedback task={model.task} />
{#if model.form}
	<fieldset disabled={model.task.busy}>
		<Body name="conventions" bind:value={model.form.conventions} />
		<button onclick={model.save}>保存约定</button>
	</fieldset>
	{#if model.saved}<p>已保存</p>{/if}
	<pre>{model.form.syntax}</pre>
	{#each model.form.channels as channel}<p>{channel.name}：{channel.note}</p>{/each}
	{#each model.form.tags as item}<p>标签 {item.tag}（{item.count}）</p>{/each}
	{#each model.form.series as item}<p>系列 {item.name}（{item.count}）</p>{/each}
{:else if model.task.error}<button onclick={model.load}>重试</button>{/if}
