<script lang="ts">
/**
 * 占几成：沿着这一行的底线从左画过去的一段墨线。
 * 放在一行里面，这一行要有 position: relative；数目由旁边的字说，这里只是画。
 */
let { of }: { of: number } = $props();
</script>

<span class="share" style:scale={`${of} 1`} aria-hidden="true"></span>

<style>
	.share {
		position: absolute;
		inset-inline: 0;
		inset-block-end: -1px;
		block-size: 2px;
		background-color: var(--ink);
		transform-origin: 0 50%;
		animation: ui-draw var(--t-rise) var(--ease-slide) backwards;
		transition: scale var(--t-3) var(--ease-slide);
	}
</style>
