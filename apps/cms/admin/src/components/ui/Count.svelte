<script lang="ts">
import { onMount } from 'svelte';

/** 会变的数字：换值时新的从下面顶上来，第一次显示时不动。 */
let { value }: { value: number | string } = $props();

let mounted = false;
onMount(() => {
	mounted = true;
});
const motion = () => (mounted ? 'roll' : undefined);
</script>

{#key value}<span class={motion()}>{value}</span>{/key}

<style>
	span {
		display: inline-block;
	}
	.roll {
		animation: ui-roll var(--t-3) var(--ease-rise);
	}
</style>
