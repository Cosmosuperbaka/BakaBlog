<script lang="ts">
import type { TokenScope } from '@bakablog/contract';
import type { tokens } from '../../lib/settings.svelte.ts';
import Feedback from '../Feedback.svelte';
import Button from '../ui/Button.svelte';
import Checkbox from '../ui/Checkbox.svelte';
import Dialog from '../ui/Dialog.svelte';
import Field from '../ui/Field.svelte';
import Input from '../ui/Input.svelte';
import { fold } from '../ui/motion.ts';
import { expiryAfter, scopeInfo, scopeOrder } from './scopes.ts';

/** 新建令牌：名称、权限范围、到期时间。创建成功后由页面关掉对话框、展示令牌。 */
let {
	open = $bindable(false),
	model,
}: { open?: boolean | undefined; model: ReturnType<typeof tokens> } = $props();

const form = $derived(model.form);
const presets = [
	{ days: 30, label: '30 天' },
	{ days: 90, label: '90 天' },
	{ days: 365, label: '一年' },
	{ days: 0, label: '不限' },
];

function toggle(scope: TokenScope, on: boolean) {
	form.scopes = on ? [...form.scopes, scope] : form.scopes.filter((item) => item !== scope);
}
</script>

<Dialog bind:open title="新建令牌" description="给 Agent 或脚本用的访问凭证。只给它做事需要的权限。" size="md" busy={model.action.busy}>
	<div class="form">
		<Feedback task={model.action} quiet inline />
		<Field label="名称" required hint="写清用在哪里，例如「写作 Agent」。" error={model.action.fields.name}>
			<Input name="name" bind:value={form.name} autocomplete="off" />
		</Field>
		<fieldset class="scopes" aria-describedby="scope-hint">
			<legend>权限范围 <span class="req">必选</span></legend>
			<p id="scope-hint" class="hint">令牌创建后不能改权限，要调整就新建一个、吊销旧的。</p>
			{#each scopeOrder as scope (scope)}
				<Checkbox
					name="scopes"
					value={scope}
					checked={form.scopes.includes(scope)}
					onchange={(event) => toggle(scope, event.currentTarget.checked)}
					hint={scopeInfo[scope].hint}
				>{scopeInfo[scope].label}</Checkbox>
			{/each}
			{#if model.action.fields.scopes}<p class="error" role="alert" transition:fold>{model.action.fields.scopes}</p>{/if}
		</fieldset>
		<Field label="到期时间" hint="留空为长期有效。到期后令牌自动失效。" error={model.action.fields.expiresAt}>
			<Input name="expiresAt" type="datetime-local" bind:value={form.expiresAt} />
		</Field>
		<div class="presets" role="group" aria-label="快捷到期时间">
			{#each presets as preset (preset.days)}
				<Button variant="ghost" size="sm" onclick={() => (form.expiresAt = expiryAfter(preset.days))}>{preset.label}</Button>
			{/each}
		</div>
	</div>
	{#snippet actions()}
		<Button variant="ghost" disabled={model.action.busy} onclick={() => (open = false)}>取消</Button>
		<Button variant="primary" busy={model.action.busy} onclick={model.create}>创建令牌</Button>
	{/snippet}
</Dialog>

<style>
	.form {
		display: grid;
		gap: var(--s-4);
	}
	.scopes {
		display: grid;
		gap: var(--s-3);
		margin: 0;
		padding: 0;
		border: 0;
		min-inline-size: 0;
	}
	legend {
		padding: 0;
		margin-block-end: var(--s-1);
		font-size: var(--fs--1);
		color: var(--ink);
	}
	.req {
		margin-inline-start: 0.4rem;
		color: var(--red);
		font-size: var(--fs--2);
	}
	.hint {
		margin: 0;
		color: var(--ink-soft);
		font-size: var(--fs--1);
	}
	.error {
		margin: 0;
		color: var(--red);
		font-size: var(--fs--1);
	}
	.presets {
		display: flex;
		flex-wrap: wrap;
		gap: var(--s-1);
		margin-block-start: calc(var(--s-2) * -1);
	}
</style>
