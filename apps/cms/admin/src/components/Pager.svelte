<script lang="ts">
import { tick } from 'svelte';
import type { PagedList, Paging } from '../lib/state.svelte.ts';
import Pagination from './ui/Pagination.svelte';

/**
 * 接 PagedList 的分页，只有一页时不出现。
 * 翻页之后从新一页的开头看起：top 是列表的外框（带 tabindex="-1"），滚回它的顶端，焦点也挪过去，
 * 键盘与读屏接着往下走。读取失败的提示写在 top 里面，翻页没成时同样看得到。
 * go 默认翻 list 本身；留言这类要顺带清空选择的模型传自己的 go。
 */
let {
	list,
	top,
	go = (page) => list.go(page),
}: {
	list: Pick<PagedList<unknown, Paging>, 'page' | 'pages' | 'total' | 'busy' | 'go'>;
	top: HTMLElement | undefined;
	go?: (page: number) => Promise<boolean>;
} = $props();

async function turn(page: number) {
	await go(page);
	await tick();
	if (!top) return;
	top.scrollTop = 0;
	if (top.getBoundingClientRect().top < 0) top.scrollIntoView({ block: 'start' });
	top.focus({ preventScroll: true });
}
</script>

{#if list.pages > 1}
	<Pagination page={list.page} pages={list.pages} total={list.total} busy={list.busy} onchange={turn} />
{/if}
