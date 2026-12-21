<script lang="ts">
/** 刚办成的那一下：勾从短的一笔起画出来。只作装饰，文字由用它的地方给。 */
let { size = 16, strokeWidth = 1.8 }: { size?: number | string; strokeWidth?: number | string } =
	$props();
</script>

<svg viewBox="0 0 24 24" width={size} height={size} stroke-width={strokeWidth} aria-hidden="true" focusable="false">
	<path d="m4 12 5 5L20 6" pathLength="1" />
</svg>

<style>
	svg {
		flex: none;
		fill: none;
		stroke: currentColor;
		stroke-linecap: round;
		stroke-linejoin: round;
	}
	path {
		stroke-dasharray: 1;
		animation: ui-tick var(--t-3) var(--ease-rise);
	}
</style>
