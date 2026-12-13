<script lang="ts">
import type { Task } from '../lib/state.svelte.ts';

let { task }: { task: Task } = $props();
</script>

{#if task.busy}<span role="status">处理中…</span>{/if}
{#if task.error}
	<div role="alert">
		{task.error.message}
		{#each Object.entries(task.fields) as [field, message]}
			<button type="button" onclick={() => document.getElementsByName(field)[0]?.focus()}>{field}：{message}</button>
		{/each}
	</div>
{/if}
