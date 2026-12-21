<script lang="ts">
import type { FriendApplication } from '@bakablog/contract';
import { fullTime, stamp } from '../time.ts';
import Button from '../ui/Button.svelte';
import { leave } from '../ui/motion.ts';

/**
 * 一条友链申请。头像地址是陌生人填的，后台不去加载它，只显示名称的首字；要看样子就点「去看看」。
 */
let {
	item,
	busy,
	locked,
	approve,
	reject,
}: {
	item: FriendApplication;
	/** 正在处理的就是这一条。 */
	busy: boolean;
	/** 正在处理任意一条，按钮暂时不可用。 */
	locked: boolean;
	approve: () => void;
	reject: () => void;
} = $props();
</script>

<article class="card" out:leave>
	<header>
		<span class="avatar" aria-hidden="true">{[...item.name][0]}</span>
		<div class="id">
			<h3>{item.name}</h3>
			<code>{item.url.replace(/^https?:\/\//, '').replace(/\/$/, '')}</code>
		</div>
	</header>
	<p>{item.description}</p>
	<p class="from">
		<time class="latin" datetime={item.createdAt} title={fullTime(item.createdAt)}>{stamp(item.createdAt)}</time>
		· {#if item.email}<a href={`mailto:${item.email}`}>{item.email}</a>{:else}没留邮箱{/if}
	</p>
	<footer>
		<Button size="sm" variant="primary" {busy} disabled={locked} onclick={approve}>通过</Button>
		<Button size="sm" disabled={locked} onclick={reject}>拒绝</Button>
		<a class="visit" href={item.url} target="_blank" rel="noopener noreferrer nofollow">去看看 ↗</a>
	</footer>
</article>

<style>
	.card {
		display: flex;
		flex-direction: column;
		gap: var(--s-3);
		padding: 1.25rem;
		border: var(--rule);
		background-color: var(--paper-hi);
	}
	header {
		display: flex;
		align-items: center;
		gap: 0.875rem;
	}
	.id {
		min-inline-size: 0;
	}
	h3 {
		font-family: var(--f-bold);
		font-weight: 700;
		font-size: 1.125rem;
		overflow-wrap: anywhere;
	}
	code {
		display: block;
		color: var(--red);
		font-size: var(--fs--2);
		overflow-wrap: anywhere;
	}
	.avatar {
		display: grid;
		flex: none;
		place-items: center;
		inline-size: 3.25rem;
		block-size: 3.25rem;
		border: 1px solid var(--ink);
		border-radius: 50%;
		background-color: var(--paper-lo);
		font-family: var(--f-black);
		font-weight: 900;
		font-size: var(--fs-2);
	}
	p {
		overflow-wrap: anywhere;
	}
	.from {
		color: var(--ink-soft);
		font-size: var(--fs--2);
	}
	footer {
		display: flex;
		align-items: center;
		gap: var(--s-2);
		margin-block-start: auto;
		padding-block-start: var(--s-1);
	}
	.visit {
		margin-inline-start: auto;
		font-size: var(--fs--1);
	}
</style>
