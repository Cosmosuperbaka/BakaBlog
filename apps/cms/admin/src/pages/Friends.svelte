<script lang="ts">
import Catalog from '../components/Catalog.svelte';
import OptionalText from '../components/OptionalText.svelte';
import { listReorder, nextSort } from '../components/reorder.ts';
import Field from '../components/ui/Field.svelte';
import Input from '../components/ui/Input.svelte';
import { api } from '../lib/app.ts';
import { friends } from '../lib/catalog.svelte.ts';

const { list, edit } = friends(api);
const form = $derived(edit.form);
const errors = $derived(edit.action.fields);

const order = listReorder({
	items: () => list.items,
	editing: () => edit.id,
	write: ({ id, version, ...fields }, sort) =>
		api.friendUpdate(id, { ...fields, sort, expectedVersion: version }),
	run: edit.mutate,
});
// 排序不再手填：新建的排在最后，之后用上移、下移调整。
$effect(() => {
	if (!edit.id) form.sort = nextSort(list.items);
});
</script>

<Catalog {list} {edit} noun="友链" hint="常去串门的人，写上名字、网址和一句话，会出现在前台的友链页。" glyph="友" title={(item) => item.name} reorder={order}>
	{#snippet leading(item)}<span class="mark" aria-hidden="true">{[...item.name][0]}</span>{/snippet}
	{#snippet meta(item)}
		<span class="url">{item.url.replace(/^https?:\/\//, '')}</span>
		{#if item.description}<span>{item.description}</span>{/if}
	{/snippet}

	<Field label="名字" required error={errors.name}><Input name="name" bind:value={form.name} /></Field>
	<Field label="网址" required hint="对方站点的首页" error={errors.url}><Input name="url" placeholder="https://" bind:value={form.url} /></Field>
	<OptionalText name="avatarUrl" label="头像地址" placeholder="https://" hint="可不填；前台用名字的第一个字代替" error={errors.avatarUrl} bind:value={form.avatarUrl} />
	<Field label="一句话" hint="最多 120 字" error={errors.description}><Input name="description" bind:value={form.description} /></Field>
</Catalog>

<style>
	.mark {
		display: grid;
		place-items: center;
		inline-size: 2.25rem;
		block-size: 2.25rem;
		border: 1px solid var(--gold-line);
		border-radius: var(--r-seal);
		background-color: color-mix(in oklab, var(--gamboge) 10%, var(--paper-hi));
		color: var(--gamboge);
		font-family: var(--f-kai);
		font-size: var(--fs-1);
	}
	.url {
		font-family: var(--f-mono);
		font-size: var(--fs--2);
	}
</style>
