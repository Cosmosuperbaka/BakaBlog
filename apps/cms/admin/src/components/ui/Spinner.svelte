<script lang="ts">
/** 处理中的小圈：一段墨线绕圈。只作装饰，状态文字由用它的地方给读屏。 */
let { size = '1em' }: { size?: string } = $props();
</script>

<svg class="spinner" viewBox="0 0 16 16" width={size} height={size} aria-hidden="true" focusable="false">
	<circle cx="8" cy="8" r="6" class="track" />
	<path d="M8 2a6 6 0 0 1 6 6" class="arc" />
</svg>

<style>
	.spinner {
		flex: none;
		animation: spin 0.9s linear infinite;
	}
	circle,
	path {
		fill: none;
		stroke: currentColor;
		stroke-width: 1.6;
		stroke-linecap: round;
	}
	.track {
		opacity: 0.22;
	}
	@keyframes spin {
		to {
			transform: rotate(1turn);
		}
	}
	/* 减弱动效时不转，只留一段弧表示还在处理。 */
	@media (prefers-reduced-motion: reduce) {
		.spinner {
			animation: none;
		}
	}
</style>
