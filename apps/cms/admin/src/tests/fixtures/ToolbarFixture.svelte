<script lang="ts">
import Bold from '@lucide/svelte/icons/bold';
import Toolbar, { type ToolEntry } from '../../editor/parts/Toolbar.svelte';

// 先给 12 个按钮，再缩到 5 个，模拟次要按钮因窗口变窄收进菜单。
let count = $state(12);
export function shrink() {
	count = 5;
}
const entries = $derived<ToolEntry[]>(
	Array.from({ length: count }, (_, index) => ({
		id: `tool-${index}`,
		label: `按钮 ${index}`,
		icon: Bold,
		run: () => {},
	})),
);
</script>

<Toolbar {entries} label="格式" />
