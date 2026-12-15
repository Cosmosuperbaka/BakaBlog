<script lang="ts" generics="Item extends { id: string }">
import ArrowDown from '@lucide/svelte/icons/arrow-down';
import ArrowUp from '@lucide/svelte/icons/arrow-up';
import Pencil from '@lucide/svelte/icons/pencil';
import Plus from '@lucide/svelte/icons/plus';
import RefreshCw from '@lucide/svelte/icons/refresh-cw';
import Trash2 from '@lucide/svelte/icons/trash-2';
import { onMount, type Snippet, tick, untrack } from 'svelte';
import type { CatalogVersionConflict } from '../lib/catalog.svelte.ts';
import { guardUnsaved } from '../lib/leave-guard.svelte.ts';
import type { Task } from '../lib/state.svelte.ts';
import Feedback from './Feedback.svelte';
import Button from './ui/Button.svelte';
import EmptyState from './ui/EmptyState.svelte';
import FormSection from './ui/FormSection.svelte';
import List from './ui/List.svelte';
import ListRow from './ui/ListRow.svelte';
import Notice from './ui/Notice.svelte';
import { ask, toast } from './ui/overlays.svelte.ts';
import Panel from './ui/Panel.svelte';
import Skeleton from './ui/Skeleton.svelte';

/**
 * 页内新建与编辑的内容目录（短记、相册、作品、友链、页面）：左边是列表，右边是表单。
 * 表单字段由页面放进来；extra 是每一行额外的动作（例如发布、撤回），
 * leading 与 meta 是标题前的小件和标题下的小字；分页与筛选条由页面用 filter、pager 放进来。
 */
let {
	list,
	edit,
	title,
	noun,
	hint,
	children,
	extra,
	leading,
	meta,
	filter,
	pager,
	total,
	glyph,
	reorder,
}: {
	list: Task & { items: Item[]; load(): Promise<boolean> };
	edit: {
		action: Task;
		versionConflict: CatalogVersionConflict | null;
		id: string | null;
		form: object;
		reset(): void;
		edit(item: Item): Promise<boolean>;
		remove(id: string): Promise<boolean>;
		save(): Promise<boolean>;
	};
	title: (item: Item) => string;
	/** 这一类东西的名字，用在题目、空状态与按钮上，例如「短记」。 */
	noun: string;
	/** 空状态里的说明：这里将来会有什么。 */
	hint: string;
	children: Snippet;
	extra?: Snippet<[Item]> | undefined;
	leading?: Snippet<[Item]> | undefined;
	meta: Snippet<[Item]>;
	filter?: Snippet | undefined;
	pager?: Snippet | undefined;
	/** 分页列表给总数；不给就用当前条数。 */
	total?: number | undefined;
	glyph?: string | undefined;
	/** 有先后之分的目录（作品、友链、页面）：给出时每行多一对上移、下移按钮。 */
	reorder?:
		| {
				move(index: number, delta: -1 | 1): Promise<boolean>;
				/** 这一步为什么不能走；undefined 表示可以。 */
				blocked(index: number, delta: -1 | 1): string | undefined;
		  }
		| undefined;
} = $props();

/**
 * 表单与打开时的内容不同就算有未保存的输入：表单每次被换成新的一份（打开、保存后重置、重新载入）
 * 就把那一刻的内容记为基线。排序不让人手填，新建时由页面预填，不算输入。
 */
function fingerprint(form: object) {
	const { sort: _sort, ...rest } = $state.snapshot(form) as Record<string, unknown>;
	return JSON.stringify(rest);
}
let baseline = '';
$effect(() => {
	const current = edit.form;
	untrack(() => {
		baseline = fingerprint(current);
	});
});
const dirty = () => fingerprint(edit.form) !== baseline;
guardUnsaved(dirty);
/** 切换到别的一项或新建之前，有没填完的输入先问一声。 */
async function discard() {
	return (
		!dirty() ||
		(await ask({
			title: '丢弃表单里没保存的输入？',
			message: '切换之后，刚才填的内容不会保留。',
			confirm: '丢弃并切换',
			danger: true,
		}))
	);
}
async function open(item: Item | null) {
	if (!(await discard())) return;
	if (item) await edit.edit(item);
	else edit.reset();
}

let loaded = $state(false);
onMount(() => {
	void list.load().then(() => (loaded = true));
});

async function save() {
	const creating = !edit.id;
	if (await edit.save()) toast(creating ? `已新建${noun}` : '已保存');
}
/** 冲突后的「重新载入」：会替换表单时先说清没保存的输入会被丢弃；列表操作的冲突不碰表单，直接刷新。 */
async function reload() {
	const conflict = edit.versionConflict;
	if (!conflict) return;
	if (
		edit.id &&
		conflict.replacesForm &&
		!(await ask({
			title: '载入最新的内容？',
			message: '表单会换成别处保存的最新内容，你刚刚输入的修改会被丢弃。',
			confirm: '重新载入',
			danger: true,
		}))
	)
		return;
	await conflict.reload();
}
/** 换位后行会被重新排列，键盘焦点要跟着那一项走，连续按才能一路移下去。 */
async function shift(id: string, index: number, delta: -1 | 1) {
	if (!(await reorder?.move(index, delta))) return;
	await tick();
	const pick = (name: string) =>
		document.querySelector<HTMLButtonElement>(`button[data-move="${id}:${name}"]:not(:disabled)`);
	(pick(delta < 0 ? 'up' : 'down') ?? pick(delta < 0 ? 'down' : 'up'))?.focus();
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
	<Panel title={noun} description={`共 ${total ?? list.items.length} 项`} flush>
		{#snippet actions()}
			<Button variant="ghost" size="sm" icon={RefreshCw} label="刷新" busy={list.busy && loaded} onclick={() => list.load()} />
			<Button size="sm" icon={Plus} onclick={() => open(null)}>新建</Button>
		{/snippet}
		{#if filter}<div class="filter">{@render filter()}</div>{/if}
		<div class="feedback"><Feedback task={list} quiet retry={() => list.load()} /></div>
		{#if !loaded && list.busy}
			<div class="pad"><Skeleton rows={4} /></div>
		{:else if list.items.length === 0 && !list.error}
			<EmptyState compact {glyph} title={`还没有${noun}`} description={hint} />
		{:else}
			<List label={noun} busy={list.busy}>
				{#each list.items as item, index (item.id)}
					{@const name = title(item) || item.id}
					{#snippet lead()}{@render leading?.(item)}{/snippet}
					{#snippet sub()}{@render meta(item)}{/snippet}
					{#snippet tail()}
						{@render extra?.(item)}
						{#if reorder}
							{@const up = reorder.blocked(index, -1)}
							{@const down = reorder.blocked(index, 1)}
							<Button variant="ghost" size="sm" icon={ArrowUp} label={up ?? `上移「${name}」`} disabled={up !== undefined || edit.action.busy || list.busy} data-move={`${item.id}:up`} onclick={() => shift(item.id, index, -1)} />
							<Button variant="ghost" size="sm" icon={ArrowDown} label={down ?? `下移「${name}」`} disabled={down !== undefined || edit.action.busy || list.busy} data-move={`${item.id}:down`} onclick={() => shift(item.id, index, 1)} />
						{/if}
						<Button variant="ghost" size="sm" icon={Pencil} label={`编辑「${name}」`} disabled={edit.action.busy} onclick={() => open(item)} />
						<Button variant="ghost" size="sm" danger icon={Trash2} label={`删除「${name}」`} disabled={edit.action.busy} onclick={() => remove(item)} />
					{/snippet}
					{#if leading}
						<ListRow title={title(item)} selected={edit.id === item.id} leading={lead} meta={sub} trailing={tail} />
					{:else}
						<ListRow title={title(item)} selected={edit.id === item.id} meta={sub} trailing={tail} />
					{/if}
				{/each}
			</List>
		{/if}
		{#if pager}<div class="pager">{@render pager()}</div>{/if}
	</Panel>

	<div class="form">
		<FormSection
			title={edit.id ? `编辑${noun}` : `新建${noun}`}
			disabled={edit.action.busy}
		>
			{#if edit.versionConflict}
				<Notice tone="warn" title={edit.versionConflict.title(noun)}>
					{#snippet actions()}<Button size="sm" busy={edit.action.busy} onclick={reload}>重新载入</Button>{/snippet}
					{edit.versionConflict.message}
				</Notice>
			{:else}
				<Feedback task={edit.action} quiet inline />
			{/if}
			{@render children()}
			{#snippet footer()}
				{#if edit.id}<Button variant="ghost" onclick={() => open(null)}>放弃编辑，改为新建</Button>{/if}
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
	.filter {
		padding: var(--s-3) var(--s-5);
		border-block-end: 1px solid var(--line);
	}
	.feedback:not(:empty) {
		padding: var(--s-3) var(--s-5) 0;
	}
	.pager {
		padding: var(--s-3) var(--s-5);
		border-block-start: 1px solid var(--line);
		background-color: color-mix(in oklab, var(--paper-lo) 55%, transparent);
	}
	.pad {
		padding: var(--s-4) var(--s-5);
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
