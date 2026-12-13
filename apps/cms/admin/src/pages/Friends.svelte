<script lang="ts">
import Catalog from '../components/Catalog.svelte';
import OptionalText from '../components/OptionalText.svelte';
import { api } from '../lib/app.ts';
import { friends } from '../lib/catalog.svelte.ts';

const { list, edit } = friends(api);
const form = $derived(edit.form);
</script>

<Catalog {list} {edit} title={(item) => item.name}>
	<label>名称<input name="name" bind:value={form.name} /></label>
	<label>网址<input name="url" bind:value={form.url} /></label>
	<OptionalText name="avatarUrl" label="头像" bind:value={form.avatarUrl} />
	<label>说明<input name="description" bind:value={form.description} /></label>
	<label>排序<input type="number" name="sort" bind:value={form.sort} /></label>
</Catalog>
