<script lang="ts">
import { ApiError, api, describe } from '../lib/api.ts';
import { session } from '../lib/state.svelte.ts';

let password = $state('');
let busy = $state(false);
let problem = $state('');
let shake = $state(false);

async function submit(event: SubmitEvent) {
	event.preventDefault();
	busy = true;
	problem = '';
	try {
		session.authenticated = (await api.login(password)).authenticated;
	} catch (error) {
		problem =
			error instanceof ApiError && error.code === 'unauthenticated'
				? '密码不对。'
				: error instanceof ApiError && error.code === 'rate_limited'
					? '试的次数太多了，过一刻钟再来。'
					: describe(error);
		shake = true;
	} finally {
		busy = false;
	}
}
</script>

<main class="login">
	<p class="title" aria-hidden="true">
		{#each '忘却之庭' as char, i}<span style:--i={i}>{char}</span>{/each}
	</p>
	<form
		class="card"
		class:shake
		onsubmit={submit}
		onanimationend={() => (shake = false)}
	>
		<h1>后台</h1>
		<p class="soft kai">写点什么之前，先报上密码。</p>
		<div class="field">
			<label for="password">密码</label>
			<!-- svelte-ignore a11y_autofocus -->
			<input
				id="password"
				class="input"
				type="password"
				autocomplete="current-password"
				bind:value={password}
				required
				autofocus
				aria-describedby={problem ? 'login-problem' : undefined}
			/>
		</div>
		{#if problem}<p id="login-problem" class="problem" role="alert">{problem}</p>{/if}
		<button class="btn primary" disabled={busy || !password}>{busy ? '正在登录…' : '登录'}</button>
	</form>
</main>

<style>
	.login {
		min-height: 100dvh;
		display: flex;
		align-items: center;
		justify-content: center;
		gap: clamp(2rem, 8vw, 6rem);
		padding: 2rem;
	}
	.title {
		writing-mode: vertical-rl;
		font-weight: 900;
		font-size: clamp(3.4rem, 12vh, 7rem);
		line-height: 1;
		letter-spacing: 0.06em;
	}
	.title span {
		display: inline-block;
		animation: ink-settle 900ms var(--ease-out) both;
		animation-delay: calc(var(--i) * 140ms + 100ms);
	}
	@keyframes ink-settle {
		from {
			opacity: 0;
			filter: blur(12px);
			translate: 0 -0.18em;
		}
	}
	.card {
		width: min(20rem, 100%);
		display: grid;
		gap: 1.1rem;
		animation: rise 700ms var(--ease-out) 500ms both;
	}
	.card h1 {
		font-size: var(--step-3);
		font-weight: 900;
	}
	@keyframes rise {
		from {
			opacity: 0;
			translate: 0 0.7rem;
		}
	}
	.card.shake {
		animation: shake 360ms var(--ease-in-out);
	}
	@keyframes shake {
		25% {
			translate: -6px 0;
		}
		50% {
			translate: 5px 0;
		}
		75% {
			translate: -3px 0;
		}
	}
	.problem {
		color: var(--life);
	}
	@media (max-width: 34em) {
		.login {
			flex-direction: column-reverse;
			gap: 2rem;
		}
		.title {
			writing-mode: horizontal-tb;
			font-size: 2.6rem;
		}
	}
</style>
