<script lang="ts">
import Eye from '@lucide/svelte/icons/eye';
import EyeOff from '@lucide/svelte/icons/eye-off';
import { admin } from '../lib/app.ts';
import Feedback from './Feedback.svelte';
import Button from './ui/Button.svelte';
import Field from './ui/Field.svelte';
import Input from './ui/Input.svelte';
import Notice from './ui/Notice.svelte';

/**
 * 密码与「进入」：登录页与中途过期的登录框共用。
 * 密码错误落在字段上，限流单独说明要等一等，其余错误（连不上服务器等）交给 Feedback。
 */
let { action = '进入' }: { action?: string | undefined } = $props();

const error = $derived(admin.auth.error);
const wrong = $derived(error?.code === 'unauthenticated');
const limited = $derived(error?.code === 'rate_limited');
let shown = $state(false);
let input = $state<HTMLInputElement>();

$effect(() => {
	// 密码错了会被清空，焦点还给输入框，直接重输。
	if (wrong) input?.focus();
});
</script>

<form
	novalidate
	onsubmit={(event) => {
		event.preventDefault();
		// 空着按进入：不发请求，焦点回到输入框。
		if (admin.password) void admin.login();
		else input?.focus();
	}}
>
	<Field label="管理密码" error={wrong ? '密码不对，再试一次' : undefined}>
		<Input
			name="password"
			type={shown ? 'text' : 'password'}
			autocomplete="current-password"
			autofocus
			bind:value={admin.password}
			bind:element={input}
		>
			{#snippet suffix()}
				<button
					type="button"
					class="peek"
					aria-label={shown ? '隐藏密码' : '显示密码'}
					aria-pressed={shown}
					onclick={() => (shown = !shown)}
				>
					{#if shown}<EyeOff class="appear" size={16} strokeWidth={1.6} />{:else}<Eye class="appear" size={16} strokeWidth={1.6} />{/if}
				</button>
			{/snippet}
		</Input>
	</Field>
	{#if limited}
		<Notice tone="warn" title="尝试太频繁">{error?.message}。</Notice>
	{:else if error && !wrong}
		<Feedback task={admin.auth} quiet />
	{/if}
	<Button type="submit" variant="primary" busy={admin.auth.busy}>
		{admin.auth.busy ? `正在${action}` : action}
	</Button>
</form>

<style>
	form {
		display: grid;
		gap: var(--s-4);
	}
	.peek {
		display: inline-grid;
		place-items: center;
		inline-size: 2rem;
		block-size: 2rem;
		margin-inline-end: -0.35rem;
		padding: 0;
		border: 0;
		background: none;
		color: var(--ink-soft);
		cursor: pointer;
		transition: color var(--t-1) var(--ease-rise);
	}
	.peek:hover {
		color: var(--ink);
	}
</style>
