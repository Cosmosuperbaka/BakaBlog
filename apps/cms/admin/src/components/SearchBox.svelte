<script lang="ts">
import { searchMaxLength } from '@bakablog/contract';
import Search from '@lucide/svelte/icons/search';
import { onDestroy } from 'svelte';
import Input from './ui/Input.svelte';

/** 列表的搜索框：停笔一会儿就查，按回车马上查；拼音还没选成字时不查。 */
let {
	list,
	label,
	placeholder,
}: {
	list: { readonly filters: { q?: string | undefined }; apply(): Promise<boolean> };
	/** 读屏名。 */
	label: string;
	placeholder: string;
} = $props();

let composing = false;
let timer: ReturnType<typeof setTimeout> | undefined;
const hold = () => clearTimeout(timer);
function search() {
	hold();
	void list.apply();
}
function soon() {
	hold();
	timer = setTimeout(search, 400);
}
onDestroy(hold);
</script>

<form role="search" onsubmit={(event) => { event.preventDefault(); search(); }}>
	<Input
		name="q"
		type="search"
		size="sm"
		icon={Search}
		maxlength={searchMaxLength}
		aria-label={label}
		{placeholder}
		bind:value={list.filters.q}
		oninput={() => composing || soon()}
		oncompositionstart={() => {
			composing = true;
			hold();
		}}
		oncompositionend={() => {
			composing = false;
			soon();
		}}
	/>
</form>
