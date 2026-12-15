<script lang="ts">
import { publishStatusSchema } from '@bakablog/contract';
import Eye from '@lucide/svelte/icons/eye';
import EyeOff from '@lucide/svelte/icons/eye-off';
import Body from '../components/Body.svelte';
import Catalog from '../components/Catalog.svelte';
import StatusFilter from '../components/content/StatusFilter.svelte';
import ImageList from '../components/media/ImageList.svelte';
import Pager from '../components/Pager.svelte';
import { statusLabel, statusTone } from '../components/status.ts';
import { fullTime, when } from '../components/time.ts';
import Badge from '../components/ui/Badge.svelte';
import Button from '../components/ui/Button.svelte';
import Field from '../components/ui/Field.svelte';
import { toast } from '../components/ui/overlays.svelte.ts';
import Select from '../components/ui/Select.svelte';
import { api } from '../lib/app.ts';
import { notes } from '../lib/catalog.svelte.ts';
import { noteImageMax } from '../lib/limits.ts';
import { mediaIndex } from '../lib/media-index.svelte.ts';

const model = notes(api);
const { list, edit } = model;
const form = $derived(edit.form);
void mediaIndex.load();

const stateOptions = publishStatusSchema.options.map((value) => ({
	value,
	label: statusLabel[value],
}));
/** 列表里每条短记只露正文的头一行，足够认出是哪一条。 */
const excerpt = (body: string) => body.replace(/\s+/g, ' ').trim().slice(0, 60);

async function toggle(id: string, draft: boolean) {
	if (await model.publish(id, draft)) toast(draft ? '已发布' : '已撤回为草稿');
}
</script>

<Catalog {list} {edit} noun="短记" hint="随手记下的一两句话，写好之后会按时间出现在前台的短记里。" glyph="记" title={(item) => excerpt(item.body)} total={list.total}>
	{#snippet filter()}<StatusFilter {list} />{/snippet}
	{#snippet pager()}<Pager {list} />{/snippet}
	{#snippet leading(item)}<Badge tone={statusTone[item.status]} dot>{statusLabel[item.status]}</Badge>{/snippet}
	{#snippet meta(item)}
		<time datetime={item.publishedAt ?? item.createdAt} title={fullTime(item.publishedAt ?? item.createdAt)}>{when(item.publishedAt ?? item.createdAt)}</time>
		{#if item.images.length}<span>{item.images.length} 张图</span>{/if}
	{/snippet}
	{#snippet extra(item)}
		<Button variant="ghost" size="sm" icon={item.status === 'draft' ? Eye : EyeOff} disabled={edit.action.busy} onclick={() => toggle(item.id, item.status === 'draft')}>{item.status === 'draft' ? '发布' : '撤回'}</Button>
	{/snippet}

	<Body variant="compact" error={edit.action.fields.body} bind:value={form.body} />
	{#if !edit.id}
		<Field label="创建时的状态" hint="选「已发布」会立刻出现在前台，选「草稿」可以稍后再发。">
			<Select name="status" options={stateOptions} bind:value={form.status} />
		</Field>
	{/if}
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
