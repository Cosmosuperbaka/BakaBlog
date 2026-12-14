<script lang="ts">
import { type ProjectInput, projectInputSchema } from '@bakablog/contract';
import Catalog from '../components/Catalog.svelte';
import MediaRef from '../components/MediaRef.svelte';
import { mediaIndex } from '../components/media/media-index.svelte.ts';
import Thumb from '../components/media/Thumb.svelte';
import OptionalText from '../components/OptionalText.svelte';
import { listReorder, nextSort } from '../components/reorder.ts';
import TagsInput from '../components/TagsInput.svelte';
import Badge from '../components/ui/Badge.svelte';
import Field from '../components/ui/Field.svelte';
import Input from '../components/ui/Input.svelte';
import Select from '../components/ui/Select.svelte';
import Textarea from '../components/ui/Textarea.svelte';
import { api } from '../lib/app.ts';
import { projects } from '../lib/catalog.svelte.ts';

const { list, edit } = projects(api);
const form = $derived(edit.form);
const errors = $derived(edit.action.fields);
void mediaIndex.load();

const order = listReorder({
	items: () => list.items,
	editing: () => edit.id,
	write: ({ id, version, ...fields }, sort) =>
		api.projectUpdate(id, { ...fields, sort, expectedVersion: version }),
	run: edit.mutate,
});
// 排序不再手填：新建的排在最后，之后用上移、下移调整。
$effect(() => {
	if (!edit.id) form.sort = nextSort(list.items);
});

const stateLabel: Record<ProjectInput['state'], string> = {
	active: '进行中',
	paused: '搁置',
	archived: '已收尾',
};
const stateTone = { active: 'ok', paused: 'warn', archived: 'neutral' } as const;
const stateOptions = projectInputSchema.shape.state.options.map((value) => ({
	value,
	label: stateLabel[value],
}));
</script>

<Catalog {list} {edit} noun="作品" hint="做过的东西：写一句简介，放上主页与源码的地址，会按列表里的先后出现在前台的作品页。" glyph="作" title={(item) => item.name} reorder={order}>
	{#snippet leading(item)}<Thumb id={item.cover?.mediaId ?? ''} size="3rem" />{/snippet}
	{#snippet meta(item)}
		<Badge tone={stateTone[item.state]} dot>{stateLabel[item.state]}</Badge>
		{#if item.year}<span class="num">{item.year}</span>{/if}
		{#if item.tags.length}<span>{item.tags.join('、')}</span>{/if}
	{/snippet}

	<Field label="名称" required error={errors.name}><Input name="name" bind:value={form.name} /></Field>
	<Field label="简介" hint="一两句话，说清这是什么" error={errors.summary}><Textarea name="summary" rows={3} bind:value={form.summary} /></Field>
	<div class="pair">
		<OptionalText name="url" label="主页" placeholder="https://" error={errors.url} bind:value={form.url} />
		<OptionalText name="repo" label="源码" placeholder="https://" error={errors.repo} bind:value={form.repo} />
	</div>
	<MediaRef bind:value={form.cover} {errors} />
	<TagsInput bind:value={form.tags} error={errors.tags} />
	<div class="trio">
		<Field label="状态" error={errors.state}><Select name="state" options={stateOptions} bind:value={form.state} /></Field>
		<Field label="开始的年份" hint="可不填" error={errors.year}>
			<Input type="number" name="year" bind:value={() => form.year, (year) => (form.year = String(year ?? '').trim() === '' ? null : Number(year))} />
		</Field>
	</div>
</Catalog>

<style>
	.pair {
		display: grid;
		grid-template-columns: repeat(2, minmax(0, 1fr));
		gap: var(--s-3);
	}
	.trio {
		display: grid;
		grid-template-columns: repeat(2, minmax(0, 1fr));
		gap: var(--s-3);
	}
	@media (width < 40rem) {
		.pair,
		.trio {
			grid-template-columns: minmax(0, 1fr);
		}
	}
</style>
