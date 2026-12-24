<script lang="ts">
import type { Snippet } from 'svelte';

/** 图与名单下面的一句小字：哪些没有算进来，哪些没有列出来。 */
let { children }: { children: Snippet } = $props();
</script>

<p>{@render children()}</p>

<style>
	p {
		margin-block-start: var(--s-3);
		color: var(--ink-soft);
		font-size: var(--fs--2);
		text-wrap: pretty;
	}
</style>
