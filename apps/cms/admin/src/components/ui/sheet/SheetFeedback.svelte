<script lang="ts">
import { ApiError } from '../../../lib/api.ts';
import { Task } from '../../../lib/state.svelte.ts';
import Feedback from '../../Feedback.svelte';
import Button from '../Button.svelte';
import Dialog from '../Dialog.svelte';
import Field from '../Field.svelte';
import Input from '../Input.svelte';
import Notice from '../Notice.svelte';
import { ask, toast } from '../overlays.svelte.ts';
import Panel from '../Panel.svelte';

let open = $state(false);
let saving = $state(false);
let answer = $state('');
const failed = new Task();
failed.error = new ApiError(400, 'invalid_input', '有 2 个字段没有填对', {
	slug: '地址已被另一篇文章占用',
	'photos.0.alt': '替代文字不能为空',
});
const offline = new Task();
offline.error = new ApiError(0, 'internal', 'Failed to fetch');

async function confirmDelete() {
	const yes = await ask({
		title: '永久删除「雨」？',
		message: '文章与它的全部历史版本都会删除，无法恢复。',
		confirm: '永久删除',
		danger: true,
	});
	answer = yes ? '确认了删除' : '取消了';
}
function save() {
	saving = true;
	setTimeout(() => {
		saving = false;
		open = false;
		toast('已保存');
	}, 900);
}
</script>

<div class="grid">
	<Panel title="对话框、确认与轻提示">
		<div class="demo">
			<Button onclick={() => (open = true)}>打开对话框</Button>
			<Button danger onclick={confirmDelete}>删除前确认</Button>
			{#if answer}<span class="muted">{answer}</span>{/if}
		</div>
		<div class="demo">
			<Button variant="ghost" onclick={() => toast('已保存')}>成功提示</Button>
			<Button variant="ghost" onclick={() => toast('部署已触发，前台几分钟后更新', 'info')}>说明</Button>
			<Button variant="ghost" onclick={() => toast('有 3 条留言等待审核', 'warn')}>提醒</Button>
			<Button variant="ghost" onclick={() => toast('部署失败：钩子返回 502', 'danger')}>出错</Button>
		</div>
	</Panel>

	<Panel title="提示条与任务反馈" description="Feedback 接一个 Task：字段错误按下就定位到同名控件。">
		<div class="stack">
			<Feedback task={failed} />
			<Field label="地址" error={failed.fields.slug}><Input name="slug" value="spring/garden" /></Field>
			<Feedback task={offline} retry={() => toast('重试了', 'info')} />
			<Notice tone="warn" title="前台还没有同步">最近的修改还没有部署，读者看到的是旧版本。</Notice>
			<Notice tone="ok">设置已保存。</Notice>
			<Notice>令牌只在创建时显示一次，请现在复制保存。</Notice>
		</div>
	</Panel>
</div>

<Dialog bind:open title="新建令牌" description="给 Agent 或脚本用的访问凭据，按需勾选权限。" busy={saving}>
	<div class="stack">
		<Field label="名称" required hint="例如「写作助手」，方便以后辨认"><Input name="name" /></Field>
		<Field label="到期时间"><Input type="datetime-local" name="expiresAt" /></Field>
	</div>
	{#snippet actions()}
		<Button disabled={saving} onclick={() => (open = false)}>取消</Button>
		<Button variant="primary" busy={saving} onclick={save}>创建</Button>
	{/snippet}
</Dialog>

<style>
	.stack {
		display: grid;
		gap: var(--s-4);
	}
	.muted {
		color: var(--ink-soft);
		font-size: var(--fs--1);
	}
</style>
