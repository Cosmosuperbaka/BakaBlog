<script lang="ts">
let { value = $bindable() }: { value: string[] } = $props();
</script>

{#each value as _, index}
	<label>标签<input name={`tags.${index}`} bind:value={value[index]} /></label>
	<button type="button" onclick={() => value.splice(index, 1)}>去掉标签</button>
{/each}
<button type="button" name="tags" onclick={() => value.push('')}>添加标签</button>
