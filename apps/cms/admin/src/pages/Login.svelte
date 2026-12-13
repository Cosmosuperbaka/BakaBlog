<script lang="ts">
import { streamFall } from 'virtual:patterns';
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
 * 登录：整面金屏风，一条流水从屏上穿过，站名竖排、钤一方印；表单是屏前的一张笺。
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

<div class="screen pt-leaf pt-enter">
	<span class="pt-dust" aria-hidden="true"></span>
	<span class="pt-dust pt-dust--br" aria-hidden="true"></span>
	<span class="pt-moon moon" aria-hidden="true"></span>
	<div class="stream" aria-hidden="true">{@html streamFall}</div>

	<div class="title" aria-hidden="true">
		<span class="name">忘却之庭</span>
		<span class="pt-seal pt-seal--tall seal">庭主</span>
	</div>

	<div class="theme"><ThemeToggle /></div>

	<main class="card">
		<h1><span class="sr-only">忘却之庭</span>后台</h1>
		<p class="lead">输入管理员密码，进入庭院。</p>
		<form
			novalidate
			onsubmit={(event) => {
				event.preventDefault();
				// 空着按登录：不发请求，焦点回到输入框。
				if (admin.password) void admin.login();
				else input?.focus();
			}}
		>
			<Field label="密码" error={wrong ? '密码不对，再试一次' : undefined}>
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
							{#if shown}<EyeOff size={16} strokeWidth={1.6} />{:else}<Eye size={16} strokeWidth={1.6} />{/if}
						</button>
					{/snippet}
				</Input>
			</Field>
			{#if limited}
				<Notice tone="warn" title="尝试太频繁">为了安全，登录暂时锁住了。过几分钟再试。</Notice>
			{:else if error && !wrong}
				<Feedback task={admin.auth} quiet />
			{/if}
			<Button type="submit" variant="primary" busy={admin.auth.busy}>
				{admin.auth.busy ? '正在登录' : '登录'}
			</Button>
		</form>
	</main>
</div>

<style>
	.screen {
		display: grid;
		align-items: center;
		justify-items: end;
		min-block-size: 100dvh;
		overflow: hidden;
		--pt-dust-size: clamp(14rem, 30vw, 28rem);
	}
	.moon {
		position: absolute;
		inset-block-start: 8%;
		inset-inline-start: 5%;
		z-index: -1;
	}
	/* 流水从屏风顶上流下来，穿过左半面。 */
	.stream {
		position: absolute;
		inset-block: -4dvh;
		inset-inline-start: clamp(-6rem, 8vw - 4rem, 14rem);
		z-index: -1;
		block-size: 108dvh;
	}
	.stream :global(svg) {
		block-size: 100%;
		inline-size: auto;
	}
	.title {
		position: absolute;
		inset-block-start: 11%;
		inset-inline-start: clamp(14rem, 44vw, 40rem);
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: var(--s-4);
		/* 印钤在金地上，留白处透出金来。 */
		--pt-seal-ground: var(--leaf);
	}
	.name {
		font-family: var(--f-display);
		font-weight: var(--w-display);
		font-size: clamp(2.75rem, 5vw, 4.25rem);
		line-height: 1;
		letter-spacing: 0.22em;
		writing-mode: vertical-rl;
		text-orientation: upright;
		color: var(--ink);
	}
	.seal {
		font-family: var(--f-display);
		font-size: clamp(1rem, 1.6vw, 1.35rem);
		writing-mode: vertical-rl;
		--pt-delay: var(--t-3);
	}
	.theme {
		position: absolute;
		inset-block-start: var(--s-4);
		inset-inline-end: var(--s-4);
		border-radius: var(--r-ctl);
		background-color: color-mix(in oklab, var(--paper) 55%, transparent);
	}
	.card {
		position: relative;
		inline-size: min(23rem, calc(100vw - 2rem));
		margin-inline-end: clamp(1rem, 9vw, 10rem);
		padding: var(--s-6) var(--s-6) var(--s-6);
		border: 1px solid var(--line-strong);
		border-block-start: 3px solid var(--leaf-deep);
		border-radius: var(--r-sheet);
		background-color: var(--paper);
		box-shadow: var(--shadow-float);
	}
	h1 {
		font-size: var(--fs-3);
		font-weight: var(--w-display);
		letter-spacing: 0.3em;
	}
	.lead {
		margin-block: var(--s-2) var(--s-5);
		color: var(--ink-soft);
		font-family: var(--f-kai);
		font-weight: var(--w-kai);
	}
	form {
		display: grid;
		gap: var(--s-4);
	}
	.peek {
		display: inline-grid;
		place-items: center;
		inline-size: 1.75rem;
		block-size: 1.75rem;
		margin-inline-end: -0.35rem;
		padding: 0;
		border: 0;
		border-radius: var(--r-ctl);
		background: none;
		color: var(--ink-soft);
		cursor: pointer;
	}
	.peek:hover {
		background-color: var(--hover);
		color: var(--ink);
	}
	@media (width < 56rem) {
		.screen {
			justify-items: center;
			align-items: end;
			padding-block-end: 12dvh;
		}
		.card {
			margin-inline: 0;
		}
		/* 窄屏上河往左让，站名竖在右上角的金地上，不压在水上。 */
		.stream {
			inset-inline-start: -16rem;
		}
		.moon {
			--pt-moon-size: 6rem;
			inset-inline-start: auto;
			inset-inline-end: 30%;
		}
		.title {
			inset-block-start: 7%;
			inset-inline-start: auto;
			inset-inline-end: 9%;
		}
		.name {
			font-size: 2.5rem;
		}
	}
</style>
