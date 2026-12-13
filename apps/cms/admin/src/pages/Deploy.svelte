<script lang="ts">
import { onMount } from 'svelte';
import Feedback from '../components/Feedback.svelte';
import { api } from '../lib/app.ts';
import { deployments } from '../lib/operations.svelte.ts';

const model = deployments(api);
onMount(() => {
	void model.list.load();
	return model.dispose;
});
</script>

<Feedback task={model.action} />
<button disabled={model.action.busy} onclick={model.trigger}>手动触发</button>
{#if model.last}<p>{model.last.message}</p>{/if}
<Feedback task={model.list} />
<button onclick={() => model.list.load()}>刷新</button>
{#each model.list.items as item}
	<p>{item.createdAt} {item.actor} {item.trigger} {item.ok ? '已接受' : '失败'} {item.httpStatus ?? ''} {item.message}</p>
{/each}
