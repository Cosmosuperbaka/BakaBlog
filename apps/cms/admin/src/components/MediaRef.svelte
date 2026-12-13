<script lang="ts">
import type { MediaRef } from '@bakablog/contract';

let {
	value = $bindable(),
	name = 'cover',
	label = '封面',
}: { value: MediaRef | null; name?: string; label?: string } = $props();
</script>

<label><input type="checkbox" checked={!!value} onchange={(event) => value = event.currentTarget.checked ? { mediaId: '', alt: '' } : null} />{label}</label>
{#if value}
	<label>媒体 ID<input name={`${name}.mediaId`} bind:value={value.mediaId} /></label>
	<label>替代文字<input name={`${name}.alt`} bind:value={value.alt} /></label>
{/if}
