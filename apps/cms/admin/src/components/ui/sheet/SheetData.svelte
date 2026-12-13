<script lang="ts">
import Pencil from '@lucide/svelte/icons/pencil';
import Plus from '@lucide/svelte/icons/plus';
import Badge from '../Badge.svelte';
import Button from '../Button.svelte';
import Checkbox from '../Checkbox.svelte';
import EmptyState from '../EmptyState.svelte';
import List from '../List.svelte';
import ListRow from '../ListRow.svelte';
import Menu from '../Menu.svelte';
import Pagination from '../Pagination.svelte';
import Panel from '../Panel.svelte';
import Skeleton from '../Skeleton.svelte';
import Table from '../Table.svelte';

const rows = [
	{ id: 'a1', title: '春分前后的庭院', status: 'published', words: 2380, date: '3月21日' },
	{
		id: 'b2',
		title: '用 Svelte 5 重写管理界面',
		status: 'scheduled',
		words: 5120,
		date: '3月18日',
	},
	{ id: 'c3', title: '雨', status: 'draft', words: 412, date: '3月2日' },
] as const;
const tones = { published: 'ok', scheduled: 'warn', draft: 'neutral' } as const;
const labels = { published: '已发布', scheduled: '定时', draft: '草稿' } as const;
let picked = $state<string[]>(['b2']);
let page = $state(4);
let busy = $state(false);
</script>

<div class="grid">
	<Panel title="表格" description="busy 时旧数据淡一点、顶上走一道线，版面不动。" flush>
		{#snippet actions()}
			<Button size="sm" variant="ghost" onclick={() => (busy = !busy)}>{busy ? '停止刷新' : '模拟刷新'}</Button>
		{/snippet}
		<Table caption="文章" {busy}>
			{#snippet head()}
				<tr>
					<th><Checkbox aria-label="全选" checked={picked.length === rows.length} indeterminate={picked.length > 0 && picked.length < rows.length} /></th>
					<th>标题</th>
					<th>状态</th>
					<th class="num">字数</th>
					<th>日期</th>
					<th class="actions"><span class="sr-only">操作</span></th>
				</tr>
			{/snippet}
			{#each rows as row (row.id)}
				<tr aria-selected={picked.includes(row.id)}>
					<td><Checkbox aria-label={`选择 ${row.title}`} checked={picked.includes(row.id)} onchange={() => (picked = picked.includes(row.id) ? picked.filter((id) => id !== row.id) : [...picked, row.id])} /></td>
					<td>{row.title}</td>
					<td><Badge tone={tones[row.status]} dot>{labels[row.status]}</Badge></td>
					<td class="num">{row.words.toLocaleString('zh-CN')}</td>
					<td class="muted nowrap">{row.date}</td>
					<td class="actions">
						<Button size="sm" variant="ghost" icon={Pencil} label="编辑" />
						<Menu items={[{ label: '复制链接' }, 'separator', { label: '移到回收站', danger: true }]} />
					</td>
				</tr>
			{/each}
		</Table>
		{#snippet footer()}
			<Pagination {page} pages={12} total={236} onchange={(next) => (page = next)} />
		{/snippet}
	</Panel>

	<Panel title="列表" description="比表格松，每行可以有两行字；给 href 时整行可点。" flush>
		<List label="最近的留言">
			<ListRow title="春分前后的庭院" href="#a">
				{#snippet meta()}<span>小林</span><span>3 分钟前</span>{/snippet}
				{#snippet trailing()}<Badge tone="warn">待审</Badge>{/snippet}
			</ListRow>
			<ListRow title="雨" href="#b" selected>
				{#snippet meta()}<span>访客</span><span>昨天</span>{/snippet}
				{#snippet trailing()}<Badge tone="ok">已通过</Badge>{/snippet}
			</ListRow>
			<ListRow title="">
				{#snippet meta()}<span>没有标题时显示占位</span>{/snippet}
			</ListRow>
		</List>
	</Panel>

	<Panel title="空状态" description="说明这里将来会有什么，再给一个开始的动作。">
		<EmptyState title="还没有文章" description="写下第一篇，它的那枝花会按发表的月份开出来。">
			{#snippet actions()}<Button variant="primary" icon={Plus}>新建文章</Button>{/snippet}
		</EmptyState>
		<EmptyState compact title="没有符合条件的留言" description="换个筛选条件试试。" />
	</Panel>

	<Panel title="加载骨架" description="只用于第一次加载、还没有数据的时候。">
		<Skeleton lines={3} />
		<div class="gap"></div>
		<Skeleton rows={3} />
	</Panel>
</div>

<style>
	.gap {
		block-size: var(--s-5);
	}
</style>
