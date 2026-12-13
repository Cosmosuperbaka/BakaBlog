<script lang="ts">
import Body from '../components/Body.svelte';
import Catalog from '../components/Catalog.svelte';
import BodyBox from '../components/content/BodyBox.svelte';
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
</script>

<Catalog {list} {edit} noun="页面" hint="「关于」「此刻」这样不属于文章的单页，可以放进前台的导航里。" glyph="页" title={(item) => item.title}>
	{#snippet meta(item)}
		<span class="slug">/{item.slug}/</span>
		{#if item.showInNav}<Badge tone="info">在导航里</Badge>{/if}
		<span class="num">排序 {item.sort}</span>
		<time datetime={item.updatedAt} title={fullTime(item.updatedAt)}>{when(item.updatedAt)}更新</time>
	{/snippet}

	<div class="pair">
		<Field label="标题" required error={errors.title}><Input name="title" bind:value={form.title} /></Field>
		<Field label="网址里的名字" hint="小写字母、数字与连字符" error={errors.slug}><Input name="slug" bind:value={form.slug} /></Field>
	</div>
	<BodyBox><Body bind:value={form.body} /></BodyBox>
	<div class="pair">
		<div class="nav"><Checkbox name="showInNav" hint="勾上后出现在前台顶部的导航里" bind:checked={form.showInNav}>显示在导航</Checkbox></div>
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
		align-items: start;
	}
	.nav {
		padding-block-start: 2rem;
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
