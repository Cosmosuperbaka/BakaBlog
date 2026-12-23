<script lang="ts">
import LoginForm from '../components/LoginForm.svelte';
import ThemeToggle from '../components/ui/ThemeToggle.svelte';

/** 登录：纸面中央一方刊头，上下双线，中间是密码。 */
</script>

<div class="screen">
	<div class="theme"><ThemeToggle /></div>
	<main class="card">
		<h1><span class="brand">BakaBlog</span><span class="tag">后台</span></h1>
		<div class="enter"><LoginForm /></div>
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
	/* 整页只有这一件事，框与按钮都比别处高一档。 */
	.card :global(.ui-box),
	.card :global(.btn) {
		block-size: 3rem;
	}
	.card :global(.btn .text) {
		margin-inline-end: -0.3em;
		letter-spacing: 0.3em;
	}
</style>
