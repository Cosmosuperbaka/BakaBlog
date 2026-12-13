<script lang="ts">
import { publishStatusSchema } from '@bakablog/contract';
import Body from '../components/Body.svelte';
import Catalog from '../components/Catalog.svelte';
import PublicationFilter from '../components/PublicationFilter.svelte';
import { api } from '../lib/app.ts';
import { notes } from '../lib/catalog.svelte.ts';

const model = notes(api);
const { list, edit } = model;
const form = $derived(edit.form);
</script>

<PublicationFilter {list} />
<Catalog {list} {edit} title={(item) => `${item.status} ${item.body}`}>
	<Body bind:value={form.body} />
	{#if !edit.id}
		<label>创建状态<select bind:value={form.status}>
			{#each publishStatusSchema.options as status}<option>{status}</option>{/each}
		</select></label>
	{/if}
	{#each form.images as image, index}
		<label>媒体 ID<input name={`images.${index}.mediaId`} bind:value={image.mediaId} /></label>
		<label>替代文字<input name={`images.${index}.alt`} bind:value={image.alt} /></label>
		<button onclick={() => model.moveImage(index, index - 1)}>前移</button>
		<button onclick={() => model.moveImage(index, index + 1)}>后移</button>
		<button onclick={() => model.removeImage(index)}>移除</button>
	{/each}
	<button name="images" onclick={model.addImage}>添加图片</button>
	{#snippet extra(item)}
		<button onclick={() => model.publish(item.id, item.status === 'draft')}>{item.status === 'draft' ? '发布' : '撤回'}</button>
	{/snippet}
</Catalog>
