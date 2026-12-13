<script lang="ts" generics="Item extends { id: string }">
import { onMount, type Snippet } from 'svelte';
import type { Task } from '../lib/state.svelte.ts';
import Feedback from './Feedback.svelte';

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
	extra?: Snippet<[Item]>;
} = $props();
onMount(() => {
	void list.load();
});
</script>

<Feedback task={edit.action} />
<fieldset disabled={edit.action.busy}>
	<legend>{edit.id ? `编辑 ${edit.id}` : '新建'}</legend>
	{@render children()}
	<button onclick={edit.save}>保存</button>
	<button onclick={edit.reset}>重置为新建</button>
</fieldset>
<Feedback task={list} />
<button onclick={() => list.load()}>刷新</button>
{#each list.items as item (item.id)}
	<fieldset disabled={edit.action.busy}>
		{title(item)} {item.id}
		<button onclick={() => edit.edit(item)}>编辑</button>
		<button onclick={() => confirm('永久删除？') && edit.remove(item.id)}>删除</button>
		{@render extra?.(item)}
	</fieldset>
{/each}
