<script lang="ts" generics="Item extends { id: string }">
import Pencil from '@lucide/svelte/icons/pencil';
import Plus from '@lucide/svelte/icons/plus';
import RefreshCw from '@lucide/svelte/icons/refresh-cw';
import Trash2 from '@lucide/svelte/icons/trash-2';
import { onMount, type Snippet } from 'svelte';
import type { Task } from '../lib/state.svelte.ts';
import Feedback from './Feedback.svelte';
import Button from './ui/Button.svelte';
import EmptyState from './ui/EmptyState.svelte';
import FormSection from './ui/FormSection.svelte';
import List from './ui/List.svelte';
import ListRow from './ui/ListRow.svelte';
import { ask, toast } from './ui/overlays.svelte.ts';
import Panel from './ui/Panel.svelte';
import Skeleton from './ui/Skeleton.svelte';

/**
 * 页内新建与编辑的内容目录（短记、相册、作品、友链、页面）：左边是列表，右边是表单。
 * 表单字段由页面放进来；extra 是每一行额外的动作（例如发布、撤回）。
 */
let {
	list,
	edit,
	title,
	children,
	extra,
}: {
	list: Task & { items: Item[]; load(): Promise<boolean> };
	edit: {
		action: Task;
		id: string | null;
		reset(): void;
		edit(item: Item): Promise<boolean>;
		remove(id: string): Promise<boolean>;
		save(): Promise<boolean>;
	};
	title: (item: Item) => string;
	children: Snippet;
	extra?: Snippet<[Item]> | undefined;
} = $props();

let loaded = $state(false);
onMount(() => {
	void list.load().then(() => (loaded = true));
});

async function save() {
	if (await edit.save()) toast(edit.id ? '已保存' : '已新建');
}
async function remove(item: Item) {
	const confirmed = await ask({
		title: `永久删除「${title(item) || item.id}」？`,
		message: '删除后无法恢复。',
		confirm: '永久删除',
		danger: true,
	});
	if (confirmed && (await edit.remove(item.id))) toast('已删除');
}
</script>

<div class="catalog">
	<Panel title={`共 ${list.items.length} 项`} flush>
		{#snippet actions()}
			<Button variant="ghost" size="sm" icon={RefreshCw} label="刷新" busy={list.busy} onclick={() => list.load()} />
			<Button size="sm" icon={Plus} onclick={edit.reset}>新建</Button>
		{/snippet}
		<div class="feedback"><Feedback task={list} quiet retry={() => list.load()} /></div>
		{#if !loaded && list.busy}
			<div class="pad"><Skeleton rows={4} /></div>
		{:else if list.items.length === 0}
			<EmptyState compact title="这里还空着" description="在右边填好表单，新建第一项。" />
		{:else}
			<List label="条目" busy={list.busy}>
				{#each list.items as item (item.id)}
					<ListRow title={title(item)} selected={edit.id === item.id}>
						{#snippet meta()}<code>{item.id}</code>{/snippet}
						{#snippet trailing()}
							{@render extra?.(item)}
							<Button variant="ghost" size="sm" icon={Pencil} label="编辑" disabled={edit.action.busy} onclick={() => edit.edit(item)} />
							<Button variant="ghost" size="sm" danger icon={Trash2} label="删除" disabled={edit.action.busy} onclick={() => remove(item)} />
						{/snippet}
					</ListRow>
				{/each}
			</List>
		{/if}
	</Panel>

	<div class="form">
		<FormSection
			title={edit.id ? '编辑' : '新建'}
			description={edit.id ? `正在编辑 ${edit.id}` : undefined}
			disabled={edit.action.busy}
		>
			<Feedback task={edit.action} quiet />
			{@render children()}
			{#snippet footer()}
				{#if edit.id}<Button variant="ghost" onclick={edit.reset}>放弃编辑，改为新建</Button>{/if}
				<Button variant="primary" busy={edit.action.busy} onclick={save}>{edit.id ? '保存' : '新建'}</Button>
			{/snippet}
		</FormSection>
	</div>
</div>

<style>
	.catalog {
		display: grid;
		grid-template-columns: minmax(0, 1fr) minmax(0, 1.15fr);
		gap: var(--s-5);
		align-items: start;
	}
	.form {
		position: sticky;
		inset-block-start: var(--s-5);
	}
	.feedback:not(:empty) {
		padding: var(--s-3) var(--s-5) 0;
	}
	.pad {
		padding: var(--s-4) var(--s-5);
	}
	code {
		font-size: var(--fs--2);
	}
	@media (width < 64rem) {
		.catalog {
			grid-template-columns: minmax(0, 1fr);
		}
		.form {
			position: static;
			order: -1;
		}
	}
</style>
