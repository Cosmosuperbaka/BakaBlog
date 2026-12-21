<script lang="ts">
import Eye from '@lucide/svelte/icons/eye';
import EyeOff from '@lucide/svelte/icons/eye-off';
import Feedback from '../components/Feedback.svelte';
import Button from '../components/ui/Button.svelte';
import Field from '../components/ui/Field.svelte';
import Input from '../components/ui/Input.svelte';
import Notice from '../components/ui/Notice.svelte';
import ThemeToggle from '../components/ui/ThemeToggle.svelte';
import { admin } from '../lib/app.ts';

/**
 * 登录：纸面中央一方刊头，上下双线，中间是密码。
 * 密码错误落在字段上，限流单独说明要等一等，其余错误（连不上服务器等）交给 Feedback。
 */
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

<div class="screen">
	<div class="theme"><ThemeToggle /></div>
	<main class="card">
		<h1><span class="brand">BakaBlog</span><span class="tag">后台</span></h1>
		<form
			class="enter"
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
				<Notice tone="warn" title="尝试太频繁">登录暂时锁住了，过几分钟再试。</Notice>
			{:else if error && !wrong}
				<Feedback task={admin.auth} quiet />
			{/if}
			<Button type="submit" variant="primary" busy={admin.auth.busy}>
				{admin.auth.busy ? '正在进入' : '进入'}
			</Button>
		</form>
	</main>
</div>

<style>
	.screen {
		display: grid;
		place-items: center;
		min-block-size: 100dvh;
		padding: var(--s-6) 1.25rem;
	}
	.theme {
		position: absolute;
		inset-block-start: var(--s-4);
		inset-inline-end: var(--s-4);
	}
	.card {
		position: relative;
		inline-size: min(26.25rem, 100%);
		padding-block: calc(2.75rem + 3px);
	}
	/* 刊头上下两道双线，从中间往两边画开。 */
	.card::before,
	.card::after {
		content: "";
		position: absolute;
		inset-inline: 0;
		border-block-start: var(--rule-double);
		animation: ui-draw var(--t-rise) var(--ease-slide);
	}
	.card::before {
		inset-block-start: 0;
	}
	.card::after {
		inset-block-end: 0;
	}
	h1 {
		display: grid;
		justify-items: center;
		gap: 0.625rem;
		margin-block-end: 2.25rem;
		line-height: 1;
	}
	.brand {
		font-family: var(--f-latin);
		font-weight: 900;
		font-style: italic;
		font-size: clamp(3.25rem, 17vw, 4.5rem);
		animation: ui-press var(--t-rise) var(--ease-rise) var(--t-1) backwards;
	}
	.tag {
		/* 末字后多出的一截字距在左边补齐，字才居中。 */
		padding-inline-start: 0.4em;
		color: var(--red);
		font-family: var(--f-bold);
		font-weight: 700;
		font-size: var(--fs--1);
		letter-spacing: 0.4em;
		animation: ui-appear var(--t-3) var(--ease-rise) var(--t-3) backwards;
	}
	form {
		display: grid;
		gap: var(--s-4);
	}
	form :global(.ui-box),
	form :global(.btn) {
		block-size: 3rem;
	}
	form :global(.btn .text) {
		margin-inline-end: -0.3em;
		letter-spacing: 0.3em;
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
