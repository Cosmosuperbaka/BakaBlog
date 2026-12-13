<script lang="ts">
import { type ProjectInput, projectInputSchema } from '@bakablog/contract';
import Catalog from '../components/Catalog.svelte';
import { mediaIndex } from '../components/content/media-index.svelte.ts';
import Thumb from '../components/content/Thumb.svelte';
import MediaRef from '../components/MediaRef.svelte';
import OptionalText from '../components/OptionalText.svelte';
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

<Catalog {list} {edit} noun="作品" hint="做过的东西：写一句简介，放上主页与源码的地址，会按排序出现在前台的作品页。" glyph="作" title={(item) => item.name}>
	{#snippet leading(item)}<Thumb id={item.cover?.mediaId ?? ''} size="3rem" />{/snippet}
	{#snippet meta(item)}
		<Badge tone={stateTone[item.state]} dot>{stateLabel[item.state]}</Badge>
		{#if item.year}<span class="num">{item.year}</span>{/if}
		{#if item.tags.length}<span>{item.tags.join('、')}</span>{/if}
		<span class="num">排序 {item.sort}</span>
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
		<Field label="排序" hint="数字小的在前" error={errors.sort}>
			<Input type="number" name="sort" bind:value={() => form.sort, (sort) => (form.sort = Number(sort) || 0)} />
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
		grid-template-columns: repeat(3, minmax(0, 1fr));
		gap: var(--s-3);
	}
	@media (width < 40rem) {
		.pair,
		.trio {
			grid-template-columns: minmax(0, 1fr);
		}
	}
</style>
