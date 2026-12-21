<script lang="ts">
import Search from '@lucide/svelte/icons/search';
import Button from '../Button.svelte';
import Checkbox from '../Checkbox.svelte';
import Field from '../Field.svelte';
import FormSection from '../FormSection.svelte';
import Input from '../Input.svelte';
import Segmented from '../Segmented.svelte';
import Select from '../Select.svelte';
import Switch from '../Switch.svelte';
import TagInput from '../TagInput.svelte';
import Textarea from '../Textarea.svelte';

let title = $state('春分前后的散步');
let slug = $state('spring/garden');
let summary = $state('雨后的苔，比平时绿一些。');
let channel = $state<string | undefined>('life');
let tags = $state(['散步', '随笔', '春']);
let status = $state<string | undefined>(undefined);
let comments = $state(true);
let auto = $state(false);
let pin = $state(true);
let query = $state('');
</script>

<div class="grid">
	<FormSection title="字段" description="标签、说明、错误由 Field 统一排；控件放进去自动关联。" columns={2}>
		<Field label="标题" required>
			<Input name="title" bind:value={title} />
		</Field>
		<Field label="地址" hint="只用小写字母、数字与连字符" error="地址只能包含小写字母、数字与连字符">
			<Input name="slug" bind:value={slug} />
		</Field>
		<Field label="栏目">
			<Select
				name="channel"
				bind:value={channel}
				options={[
					{ value: 'life', label: '生活' },
					{ value: 'tech', label: '技术' },
				]}
			/>
		</Field>
		<Field label="字数上限" hint="不可改">
			<Input value="2000" disabled>
				{#snippet suffix()}字{/snippet}
			</Input>
		</Field>
		<div class="wide">
			<Field label="摘要" hint="列表与分享卡片上显示，一两句即可">
				{#snippet aside()}{summary.length} / 200{/snippet}
				<Textarea name="summary" bind:value={summary} rows={2} />
			</Field>
		</div>
		<div class="wide">
			<Field label="标签">
				<TagInput bind:value={tags} suggestions={['技术', '读书', '旅行', '散步']} />
			</Field>
		</div>
		{#snippet footer()}
			<Button variant="ghost">放弃修改</Button>
			<Button variant="primary">保存</Button>
		{/snippet}
	</FormSection>

	<div class="stack">
		<FormSection title="勾选与开关" description="要和表单一起保存的用复选框；立即生效的用开关。">
			<Checkbox bind:checked={comments} hint="关掉后已有留言仍然显示">开放留言</Checkbox>
			<Checkbox bind:checked={pin}>置顶</Checkbox>
			<Checkbox indeterminate>部分选中</Checkbox>
			<Checkbox disabled>不可用</Checkbox>
			<Switch bind:checked={auto} hint="公开内容变化后自动触发前台重建">自动部署</Switch>
			<Switch disabled checked>不可用</Switch>
		</FormSection>
		<FormSection title="工具栏" description="列表上方的筛选：分段选择选中即生效，搜索框紧凑一档。">
			<div class="toolbar">
				<Segmented
					label="按状态筛选"
					bind:value={status}
					options={[
						{ value: undefined, label: '全部', count: 42 },
						{ value: 'draft', label: '草稿', count: 5 },
						{ value: 'scheduled', label: '定时', count: 1 },
						{ value: 'published', label: '已发布', count: 36 },
					]}
				/>
				<Input size="sm" icon={Search} placeholder="搜索标题" bind:value={query} aria-label="搜索标题" />
			</div>
		</FormSection>
		<FormSection title="整组禁用" description="提交中把整组字段禁用，防止改到一半。" disabled>
			<Field label="名称"><Input value="BakaBlog" /></Field>
			<Field label="说明"><Textarea value="生活与技术" rows={2} /></Field>
		</FormSection>
	</div>
</div>

<style>
	.stack {
		display: grid;
		gap: var(--s-5);
	}
	.toolbar {
		display: flex;
		flex-wrap: wrap;
		gap: var(--s-3);
		align-items: center;
	}
	.toolbar > :global(:last-child) {
		flex: 1 1 12rem;
	}
</style>
