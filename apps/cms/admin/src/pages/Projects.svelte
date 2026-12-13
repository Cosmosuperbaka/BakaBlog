<script lang="ts">
import { projectInputSchema } from '@bakablog/contract';
import Catalog from '../components/Catalog.svelte';
import MediaRef from '../components/MediaRef.svelte';
import OptionalText from '../components/OptionalText.svelte';
import TagsInput from '../components/TagsInput.svelte';
import { api } from '../lib/app.ts';
import { projects } from '../lib/catalog.svelte.ts';

const { list, edit } = projects(api);
const form = $derived(edit.form);
</script>

<Catalog {list} {edit} title={(item) => item.name}>
	<label>名称<input name="name" bind:value={form.name} /></label>
	<label>简介<textarea name="summary" bind:value={form.summary}></textarea></label>
	<OptionalText name="url" label="主页" bind:value={form.url} />
	<OptionalText name="repo" label="源码" bind:value={form.repo} />
	<MediaRef bind:value={form.cover} />
	<TagsInput bind:value={form.tags} />
	<label>状态<select name="state" bind:value={form.state}>{#each projectInputSchema.shape.state.options as state}<option>{state}</option>{/each}</select></label>
	<label>年份<input type="number" name="year" bind:value={() => form.year, (year) => form.year = year ?? null} /></label>
	<label>排序<input type="number" name="sort" bind:value={form.sort} /></label>
</Catalog>
