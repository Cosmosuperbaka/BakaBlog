<script lang="ts">
import Confirmer from '../Confirmer.svelte';
import ThemeToggle from '../ThemeToggle.svelte';
import Toaster from '../Toaster.svelte';
import SheetActions from './SheetActions.svelte';
import SheetData from './SheetData.svelte';
import SheetFeedback from './SheetFeedback.svelte';
import SheetForms from './SheetForms.svelte';
</script>

<div class="sheet">
	<header class="top">
		<div>
			<h1>控件样张</h1>
			<p>管理界面的通用控件都在 <code>src/components/ui/</code>，这里逐个摆出各种状态。只在开发服务里能打开。</p>
		</div>
		<ThemeToggle withLabel />
	</header>
	<SheetActions />
	<SheetForms />
	<SheetData />
	<SheetFeedback />
</div>
<Confirmer />
<Toaster />

<style>
	.sheet {
		display: grid;
		gap: var(--s-6);
		max-inline-size: 72rem;
		margin-inline: auto;
		padding: var(--s-6) var(--s-5) var(--s-9);
	}
	.top {
		display: flex;
		align-items: flex-start;
		justify-content: space-between;
		gap: var(--s-4);
	}
	h1 {
		font-size: var(--fs-3);
		letter-spacing: 0.12em;
	}
	p {
		margin-block-start: var(--s-2);
		color: var(--ink-soft);
		font-family: var(--f-serif);
	}
	.sheet :global(.demo) {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--s-3);
	}
	.sheet :global(.demo + .demo) {
		margin-block-start: var(--s-4);
	}
	.sheet :global(.demo-label) {
		inline-size: 100%;
		color: var(--ink-soft);
		font-size: var(--fs--2);
		letter-spacing: 0.12em;
	}
	.sheet :global(.grid) {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(min(100%, 30rem), 1fr));
		gap: var(--s-5);
		align-items: start;
	}
</style>
