<script lang="ts">
import { untrack } from 'svelte';
import Catalog from '../../components/Catalog.svelte';
import ImageList from '../../components/media/ImageList.svelte';
import { api } from '../../lib/app.ts';
import { notes } from '../../lib/catalog.svelte.ts';
import { noteImageMax } from '../../lib/limits.ts';

// 与短记页相同的目录与配图接法，只多把模型交给测试，省掉正文与状态筛选。
let { onmodel }: { onmodel: (model: ReturnType<typeof notes>) => void } = $props();
const model = notes(api);
untrack(() => onmodel(model));
const { list, edit } = model;
const form = $derived(edit.form);
</script>

<Catalog {list} {edit} noun="短记" hint="" title={(item) => item.body} total={list.total}>
	{#snippet meta(item)}{item.body}{/snippet}
	<ImageList
		prefix="images"
		max={noteImageMax}
		items={form.images}
		errors={edit.action.fields}
		onadd={(ids) => form.images.push(...ids.map((mediaId) => ({ mediaId, alt: '' })))}
		onmove={model.moveImage}
		onremove={model.removeImage}
	/>
</Catalog>
