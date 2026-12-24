<script lang="ts">
import ChevronDown from '@lucide/svelte/icons/chevron-down';
import { flow, leave } from '../ui/motion.ts';
import Folded from './Folded.svelte';
import Remark from './Remark.svelte';
import Share from './Share.svelte';
import { number, percent } from './words.ts';

/**
 * 从多到少的一份名单：名字、打开几次、占 total 的几成。
 * 名字与网址都是访问者那边来的，只当文字显示；带着引荐页的可以展开看是哪几个网址。
 */
let {
	title,
	items,
	total,
	note = '',
	few = 8,
	code = false,
	aside = false,
}: {
	title: string;
	items: {
		name: string;
		views: number;
		note?: string | undefined;
		links?: { url: string; views: number }[] | undefined;
	}[];
	/** 一共几次。名单只列到最多的若干项，占比仍照全部来算。 */
	total: number;
	/** 名单下面的一句说明。 */
	note?: string;
	few?: number;
	/** 名字是地址，用等宽。 */
	code?: boolean;
	/** 边栏里的小名单，题目小一档。 */
	aside?: boolean;
} = $props();

const listed = $derived(items.reduce((sum, { views }) => sum + views, 0));
const foot = $derived((listed < total ? `只列了最多的 ${items.length} 个。` : '') + note);
</script>

{#snippet row({ name, views, note, links }: (typeof items)[number])}
	<span class="name">
		{#if code}<code>{name}</code>{:else}{name}{/if}{#if links?.length}&ensp;<span class="note open">{links.length} 个网址<ChevronDown size={13} strokeWidth={1.7} aria-hidden="true" /></span>{:else if note}&ensp;<span class="note">{note}</span>{/if}
	</span>
	<span class="views latin num">{number(views)}<span class="sr-only"> 次</span></span>
	<span class="part latin num">{percent(views / total)}</span>
	<Share of={views / total} />
{/snippet}

<section class={[aside && 'aside']}>
	<header><h2>{title}</h2><span class="ui-label" aria-hidden="true">打开</span></header>
	<Folded {items} {few} unit="个">
		{#snippet children(shown)}
			<ol {@attach flow}>
				{#each shown as item (item.name)}
					<li data-row tabindex="-1" out:leave>
						{#if item.links?.length}
							<details>
								<summary class="row">{@render row(item)}</summary>
								<ul>
									{#each item.links as { url, views } (url)}
										<li><a href={url} target="_blank" rel="noopener noreferrer nofollow">{url}</a><span class="latin num">{number(views)}<span class="sr-only"> 次</span></span></li>
									{/each}
								</ul>
							</details>
						{:else}
							<div class="row">{@render row(item)}</div>
						{/if}
					</li>
				{/each}
			</ol>
		{/snippet}
	</Folded>
	{#if foot}<Remark>{foot}</Remark>{/if}
</section>

<style>
	header {
		display: flex;
		align-items: baseline;
		justify-content: space-between;
		gap: var(--s-3);
		padding: 0 0.875rem var(--s-2) 0;
		border-block-end: 2px solid var(--ink);
	}
	/* 次数后面还有一栏占比，栏名对着次数。 */
	header .ui-label {
		margin-inline-end: 3.5rem;
	}
	h2 {
		font-size: var(--fs-2);
		line-height: 1.8rem;
	}
	.aside h2 {
		font-size: var(--fs-1);
	}
	ol,
	ul {
		margin: 0;
		padding: 0;
		list-style: none;
	}
	li {
		outline-offset: -2px;
	}
	.row {
		position: relative;
		display: grid;
		grid-template-columns: minmax(0, 1fr) auto 3.5rem;
		align-items: baseline;
		padding: 0.7rem 0.875rem;
		border-block-end: var(--rule-soft);
		font-size: var(--fs--1);
		transition: background-color var(--t-1) var(--ease-rise);
	}
	summary {
		cursor: pointer;
	}
	summary::-webkit-details-marker {
		display: none;
	}
	summary:hover {
		background-color: var(--hover);
	}
	.name {
		padding-inline-end: var(--s-3);
		/* 域名里有连字符的，只在连字符处断会断出一长串短行。 */
		word-break: break-all;
	}
	.note {
		color: var(--ink-soft);
		font-size: var(--fs--2);
	}
	.open {
		display: inline-flex;
		align-items: center;
		gap: 0.15rem;
		white-space: nowrap;
	}
	details[open] .open :global(svg) {
		scale: 1 -1;
	}
	.part {
		color: var(--ink-soft);
	}
	.num {
		text-align: end;
	}
	ul {
		padding: var(--s-2) 0.875rem var(--s-2) var(--s-5);
		border-block-end: var(--rule-soft);
	}
	ul li {
		display: flex;
		align-items: baseline;
		justify-content: space-between;
		gap: var(--s-4);
		padding-block: 0.3rem;
		padding-inline-end: 3.5rem;
		font-size: var(--fs--2);
	}
	ul a {
		min-inline-size: 0;
		font-family: var(--f-mono);
		text-decoration: none;
		overflow-wrap: anywhere;
	}
	.aside .row {
		padding-block: 0.5rem;
	}
</style>
