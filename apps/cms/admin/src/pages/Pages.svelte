<script lang="ts">
import Body from '../components/Body.svelte';
import Catalog from '../components/Catalog.svelte';
import { api } from '../lib/app.ts';
import { pages } from '../lib/catalog.svelte.ts';

const { list, edit } = pages(api);
const form = $derived(edit.form);
</script>

<Catalog {list} {edit} title={(item) => `${item.title} /${item.slug}/`}>
	<label>标题<input name="title" bind:value={form.title} /></label>
	<label>地址<input name="slug" bind:value={form.slug} /></label>
	<Body bind:value={form.body} />
	<label><input type="checkbox" name="showInNav" bind:checked={form.showInNav} />显示在导航</label>
	<label>排序<input type="number" name="sort" bind:value={form.sort} /></label>
</Catalog>
