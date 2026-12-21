<script lang="ts">
/** 正在等：一小段墨线来回走，size 是线的长度。只作装饰，状态文字由用它的地方给读屏。 */
let { size = '1.5em' }: { size?: string } = $props();
</script>

<span class="waiting" style:inline-size={size} aria-hidden="true"></span>

<style>
	.waiting {
		position: relative;
		display: inline-block;
		flex: none;
		block-size: 2px;
		overflow: clip;
		vertical-align: middle;
		background-color: color-mix(in oklab, currentColor 22%, transparent);
	}
	.waiting::after {
		content: "";
		position: absolute;
		inset-block: 0;
		inset-inline-start: 0;
		inline-size: 30%;
		background-color: currentColor;
		animation: ui-sweep calc(var(--t-rise) * 1.5) linear infinite;
	}
</style>
