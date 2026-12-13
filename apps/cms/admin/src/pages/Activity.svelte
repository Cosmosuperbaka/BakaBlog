<script lang="ts">
import { onMount } from 'svelte';
import Pager from '../components/Pager.svelte';
import { api } from '../lib/app.ts';
import { activityLog } from '../lib/operations.svelte.ts';

const list = activityLog(api);
onMount(() => {
	void list.load();
});
</script>

<Pager {list} />
{#each list.items as item}
	<p>{item.createdAt} {item.actor} {item.action} {item.subject} {item.subjectId ?? ''}</p>
{/each}
