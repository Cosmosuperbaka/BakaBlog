<script lang="ts">
import Catalog from '../components/Catalog.svelte';
import MediaRef from '../components/MediaRef.svelte';
import PublicationFilter from '../components/PublicationFilter.svelte';
import { api } from '../lib/app.ts';
import { albums } from '../lib/catalog.svelte.ts';

const model = albums(api);
const { list, edit } = model;
const form = $derived(edit.form);
</script>

<PublicationFilter {list} />
<Catalog {list} {edit} title={(item) => `${item.status} ${item.title}（${item.photos.length} 张）`}>
	<label>标题<input name="title" bind:value={form.title} /></label>
	<label>地址<input name="slug" bind:value={form.slug} /></label>
	<label>说明<textarea name="description" bind:value={form.description}></textarea></label>
	<label>拍摄时间<input name="period" bind:value={form.period} /></label>
	<label>地点<input name="place" bind:value={form.place} /></label>
	<MediaRef bind:value={form.cover} />
	{#each form.photos as photo, index}
		<fieldset>
			<legend>照片 {index + 1}</legend>
			<label>媒体 ID<input name={`photos.${index}.mediaId`} bind:value={photo.mediaId} /></label>
			<label>替代文字<input name={`photos.${index}.alt`} bind:value={photo.alt} /></label>
			<label>说明<input name={`photos.${index}.caption`} bind:value={photo.caption} /></label>
			<button onclick={() => model.movePhoto(index, index - 1)}>前移</button>
			<button onclick={() => model.movePhoto(index, index + 1)}>后移</button>
			<button onclick={() => model.removePhoto(index)}>移除</button>
		</fieldset>
	{/each}
	<button name="photos" onclick={model.addPhoto}>添加照片</button>
	{#snippet extra(item)}
		<button onclick={() => model.publish(item.id, item.status === 'draft')}>{item.status === 'draft' ? '发布' : '撤回'}</button>
	{/snippet}
</Catalog>
