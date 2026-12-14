<script lang="ts">
import Body from '../components/Body.svelte';
import Catalog from '../components/Catalog.svelte';
import { listReorder, nextSort } from '../components/reorder.ts';
import { fullTime, when } from '../components/time.ts';
import Badge from '../components/ui/Badge.svelte';
import Checkbox from '../components/ui/Checkbox.svelte';
import Field from '../components/ui/Field.svelte';
import Input from '../components/ui/Input.svelte';
import { api } from '../lib/app.ts';
import { pages } from '../lib/catalog.svelte.ts';

const { list, edit } = pages(api);
const form = $derived(edit.form);
const errors = $derived(edit.action.fields);

const order = listReorder({
	items: () => list.items,
	editing: () => edit.id,
	write: ({ id, version, createdAt: _created, updatedAt: _updated, ...fields }, sort) =>
		api.pageUpdate(id, { ...fields, sort, expectedVersion: version }),
	run: edit.mutate,
});
// 排序不再手填：新建的排在最后，之后用上移、下移调整。
$effect(() => {
	if (!edit.id) form.sort = nextSort(list.items);
});
</script>

<Catalog {list} {edit} noun="页面" hint="「关于」「此刻」这样不属于文章的单页，可以放进前台的导航里。" glyph="页" title={(item) => item.title} reorder={order}>
	{#snippet meta(item)}
		<span class="slug">/{item.slug}/</span>
		{#if item.showInNav}<Badge tone="info">在导航里</Badge>{/if}
		<time datetime={item.updatedAt} title={fullTime(item.updatedAt)}>{when(item.updatedAt)}更新</time>
	{/snippet}

	<div class="pair">
		<Field label="标题" required error={errors.title}><Input name="title" bind:value={form.title} /></Field>
		<Field label="网址里的名字" hint="小写字母、数字与连字符" error={errors.slug}><Input name="slug" bind:value={form.slug} /></Field>
	</div>
	<Body error={errors.body} bind:value={form.body} />
	<Checkbox name="showInNav" hint="勾上后出现在前台顶部的导航里" bind:checked={form.showInNav}>显示在导航</Checkbox>
</Catalog>

<style>
	.pair {
		display: grid;
		grid-template-columns: repeat(2, minmax(0, 1fr));
		gap: var(--s-3);
		align-items: start;
	}
	.slug {
		font-family: var(--f-mono);
		font-size: var(--fs--2);
	}
	@media (width < 40rem) {
		.pair {
			grid-template-columns: minmax(0, 1fr);
		}
	}
</style>
