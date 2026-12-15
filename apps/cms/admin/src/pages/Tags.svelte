<script lang="ts">
import GitMerge from '@lucide/svelte/icons/git-merge';
import Pencil from '@lucide/svelte/icons/pencil';
import RefreshCw from '@lucide/svelte/icons/refresh-cw';
import Search from '@lucide/svelte/icons/search';
import Trash2 from '@lucide/svelte/icons/trash-2';
import { onMount } from 'svelte';
import Feedback from '../components/Feedback.svelte';
import RenameDialog from '../components/tags/RenameDialog.svelte';
import Button from '../components/ui/Button.svelte';
import EmptyState from '../components/ui/EmptyState.svelte';
import Input from '../components/ui/Input.svelte';
import { ask, toast } from '../components/ui/overlays.svelte.ts';
import Panel from '../components/ui/Panel.svelte';
import Skeleton from '../components/ui/Skeleton.svelte';
import Table from '../components/ui/Table.svelte';
import { api } from '../lib/app.ts';
import { tags } from '../lib/catalog.svelte.ts';

const model = tags(api);
const { list } = model;
let loaded = $state(false);
let query = $state('');
let open = $state(false);
let mode = $state<'rename' | 'merge'>('rename');
let source = $state<{ tag: string; count: number } | null>(null);

onMount(() => {
	void list.load().then(() => (loaded = true));
});

const shown = $derived(
	query.trim() ? list.items.filter((item) => item.tag.includes(query.trim())) : list.items,
);
const most = $derived(Math.max(1, ...list.items.map((item) => item.count)));
const uses = $derived(list.items.reduce((sum, item) => sum + item.count, 0));

/** 确认前先重新取一次数，影响条数以此刻为准，别处刚改过也不会拿旧数字让人拍板。 */
async function remove(item: { tag: string; count: number }) {
	// 读取失败时错误已显示在列表上方，不再拿旧数字让人确认。
	if (!(await list.load())) return;
	const fresh = list.items.find((entry) => entry.tag === item.tag);
	if (!fresh) {
		toast('这个标签已经没有内容在用了');
		return;
	}
	const confirmed = await ask({
		title: `删除标签「${fresh.tag}」？`,
		message: `会从 ${fresh.count} 项内容上移除这个标签，包括作品和回收站里的文章；内容本身不会删除。删除后不能自动恢复。`,
		confirm: '删除标签',
		danger: true,
	});
	if (confirmed && (await model.remove(fresh.tag))) {
		toast(
			model.updated ? `已删除标签，改动了 ${model.updated} 项内容` : '已删除标签，没有内容需要改动',
		);
	}
}

function begin(item: { tag: string; count: number }, next: 'rename' | 'merge') {
	source = item;
	mode = next;
	open = true;
}
</script>

<Panel title="全部标签" description={list.items.length ? `共 ${list.items.length} 个，合计用在 ${uses} 处` : undefined} flush>
	{#snippet actions()}
		<div class="search"><Input size="sm" icon={Search} type="search" placeholder="找标签" aria-label="按名字找标签" bind:value={query} /></div>
		<Button variant="ghost" size="sm" icon={RefreshCw} label="刷新" busy={list.busy && loaded} onclick={() => list.load()} />
	{/snippet}
	<div class="feedback"><Feedback task={list} quiet retry={() => list.load()} /><Feedback task={model.action} quiet /></div>
	{#if !loaded && list.busy}
		<div class="pad"><Skeleton rows={5} /></div>
	{:else if list.items.length === 0 && !list.error}
		<EmptyState glyph="签" title="还没有标签" description="给文章、作品加上标签之后，它们会汇集到这里，可以统一改名或合并。" />
	{:else if shown.length === 0}
		<EmptyState compact title="没有叫这个名字的标签" description="换个字试试。" />
	{:else}
		<Table caption="标签与使用数量" busy={list.busy}>
			{#snippet head()}
				<tr><th>标签</th><th class="wide">用在多少项内容上</th><th></th></tr>
			{/snippet}
			{#each shown as item (item.tag)}
				<tr>
					<td><span class="name">{item.tag}</span></td>
					<td>
						<div class="use">
							<span class="num count">{item.count}</span>
							<span class="bar" aria-hidden="true"><span style:inline-size={`${(item.count / most) * 100}%`}></span></span>
						</div>
					</td>
					<td class="actions">
						<Button variant="ghost" size="sm" icon={Pencil} label={`给「${item.tag}」改名`} disabled={list.busy} onclick={() => begin(item, 'rename')}>改名</Button>
						<Button variant="ghost" size="sm" icon={GitMerge} label={`把「${item.tag}」合并到别的标签`} disabled={list.busy || list.items.length < 2} onclick={() => begin(item, 'merge')}>合并</Button>
						<Button variant="ghost" size="sm" danger icon={Trash2} label={`删除标签「${item.tag}」`} disabled={list.busy || model.action.busy} onclick={() => remove(item)}>删除</Button>
					</td>
				</tr>
			{/each}
		</Table>
	{/if}
</Panel>

<RenameDialog bind:open {model} {mode} {source} />

<style>
	.search {
		inline-size: 12rem;
	}
	.feedback:not(:empty) {
		padding: var(--s-3) var(--s-5) 0;
	}
	.pad {
		padding: var(--s-4) var(--s-5);
	}
	.name {
		font-size: var(--fs-0);
	}
	.wide {
		inline-size: 55%;
	}
	.use {
		display: flex;
		align-items: center;
		gap: var(--s-3);
	}
	.count {
		min-inline-size: 2rem;
		text-align: end;
	}
	.bar {
		flex: 1;
		max-inline-size: 22rem;
		block-size: 0.5rem;
		border-radius: var(--r-round);
		background-color: var(--hover);
		overflow: hidden;
	}
	.bar > span {
		display: block;
		block-size: 100%;
		border-radius: var(--r-round);
		background-image: linear-gradient(90deg, var(--gamboge), color-mix(in oklab, var(--gamboge) 55%, var(--gilt)));
		transition: inline-size var(--t-3) var(--ease-out);
	}
</style>
