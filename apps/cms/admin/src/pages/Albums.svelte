<script lang="ts">
import Eye from '@lucide/svelte/icons/eye';
import EyeOff from '@lucide/svelte/icons/eye-off';
import Catalog from '../components/Catalog.svelte';
import StatusFilter from '../components/content/StatusFilter.svelte';
import MediaRef from '../components/MediaRef.svelte';
import ImageList from '../components/media/ImageList.svelte';
import Thumb from '../components/media/Thumb.svelte';
import Pager from '../components/Pager.svelte';
import { statusLabel, statusTone } from '../components/status.ts';
import Badge from '../components/ui/Badge.svelte';
import Button from '../components/ui/Button.svelte';
import Field from '../components/ui/Field.svelte';
import Input from '../components/ui/Input.svelte';
import { toast } from '../components/ui/overlays.svelte.ts';
import Textarea from '../components/ui/Textarea.svelte';
import { api } from '../lib/app.ts';
import { albums } from '../lib/catalog.svelte.ts';
import { albumPhotoMax } from '../lib/limits.ts';
import { mediaIndex } from '../lib/media-index.svelte.ts';

const model = albums(api);
const { list, edit } = model;
const form = $derived(edit.form);
const errors = $derived(edit.action.fields);
void mediaIndex.load();

async function toggle(id: string, draft: boolean) {
	if (await model.publish(id, draft)) toast(draft ? '已发布' : '已撤回为草稿');
}
</script>

<Catalog {list} {edit} noun="相册" hint="把一组照片收成一本，配上说明、时间与地点，发布后出现在前台的相册里。" glyph="影" title={(item) => item.title} total={list.total}>
	{#snippet filter()}<StatusFilter {list} />{/snippet}
	{#snippet pager()}<Pager {list} />{/snippet}
	{#snippet leading(item)}<Thumb id={(item.cover ?? item.photos[0])?.mediaId ?? ''} size="3rem" />{/snippet}
	{#snippet meta(item)}
		<Badge tone={statusTone[item.status]} dot>{statusLabel[item.status]}</Badge>
		<span>{item.photos.length} 张</span>
		{#if item.period}<span>{item.period}</span>{/if}
		{#if item.place}<span>{item.place}</span>{/if}
	{/snippet}
	{#snippet extra(item)}
		<Button variant="ghost" size="sm" icon={item.status === 'draft' ? Eye : EyeOff} disabled={edit.action.busy} onclick={() => toggle(item.id, item.status === 'draft')}>{item.status === 'draft' ? '发布' : '撤回'}</Button>
	{/snippet}

	<Field label="标题" required error={errors.title}><Input name="title" bind:value={form.title} /></Field>
	<div class="pair">
		<Field label="拍摄时间" hint="自由写，例如「2026 年秋」" error={errors.period}><Input name="period" bind:value={form.period} /></Field>
		<Field label="地点" error={errors.place}><Input name="place" bind:value={form.place} /></Field>
	</div>
	<Field label="说明" hint="相册页顶部的一段话" error={errors.description}><Textarea name="description" rows={3} bind:value={form.description} /></Field>
	<Field label="网址里的名字" hint={edit.id ? '改了之后旧地址会失效' : '小写字母、数字与连字符；留空时按标题生成'} error={errors.slug}><Input name="slug" bind:value={form.slug} /></Field>
	<MediaRef bind:value={form.cover} {errors} />
	<div class="photos">
		<h3 class="sub">照片<span class="num">{form.photos.length}</span></h3>
		<ImageList
			prefix="photos"
			max={albumPhotoMax}
			caption
			addLabel="添加照片"
			items={form.photos}
			{errors}
			onadd={(ids) => form.photos.push(...ids.map((mediaId) => ({ mediaId, alt: '', caption: '' })))}
			onmove={model.movePhoto}
			onremove={model.removePhoto}
		/>
	</div>
</Catalog>

<style>
	.pair {
		display: grid;
		grid-template-columns: repeat(2, minmax(0, 1fr));
		gap: var(--s-3);
	}
	.photos {
		display: grid;
		gap: var(--s-3);
	}
	.sub {
		display: flex;
		align-items: baseline;
		gap: var(--s-2);
		margin: 0;
		font-size: var(--fs--1);
		font-weight: 600;
	}
	.sub .num {
		color: var(--ink-faint);
		font-weight: 400;
	}
</style>
