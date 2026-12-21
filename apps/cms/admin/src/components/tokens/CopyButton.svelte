<script lang="ts">
import Copy from '@lucide/svelte/icons/copy';
import Button from '../ui/Button.svelte';
import { toast } from '../ui/overlays.svelte.ts';
import Tick from '../ui/Tick.svelte';

/**
 * 把一段文字复制到剪贴板。浏览器不允许时（例如非 HTTPS 页面）提示手动选中，
 * 不假装成功。
 */
let {
	text,
	label = '复制',
	size = 'sm',
	variant = 'secondary',
}: {
	text: string;
	label?: string | undefined;
	size?: 'md' | 'sm' | undefined;
	variant?: 'primary' | 'secondary' | 'ghost' | undefined;
} = $props();

let done = $state(false);
let timer: ReturnType<typeof setTimeout> | undefined;

async function copy() {
	try {
		await navigator.clipboard.writeText(text);
	} catch {
		toast('浏览器不允许自动复制，请手动选中后复制。', 'warn');
		return;
	}
	done = true;
	clearTimeout(timer);
	timer = setTimeout(() => (done = false), 1800);
}
</script>

<Button {variant} {size} icon={done ? Tick : Copy} onclick={copy}>{done ? '已复制' : label}</Button>
