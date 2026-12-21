<script lang="ts">
import { flow, fold, leave } from '../../components/ui/motion.ts';

let { items, notice }: { items: string[]; notice: string | null } = $props();
</script>

{#if notice}<p transition:fold>{notice}</p>{/if}
<ul {@attach flow}>
	{#each items as item (item)}<li out:leave>{item}</li>{/each}
</ul>
