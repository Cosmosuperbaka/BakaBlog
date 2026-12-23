<script lang="ts">
import X from '@lucide/svelte/icons/x';
import type { postEditor } from '../../lib/post-editor.svelte.ts';
import Button from '../ui/Button.svelte';
import { flow, fold, leave } from '../ui/motion.ts';
import { ask } from '../ui/overlays.svelte.ts';

/** 这篇文章用过的地址。旧链接会跳到现在这个；去掉一条，它就让给别的文章用。 */
let { model, explain }: { model: ReturnType<typeof postEditor>; explain: () => void } = $props();

const uid = $props.id();
const slugs = $derived(model.post?.previousSlugs.toReversed() ?? []);
// 已发布文章有没更新的修改时，先不动服务器上的那一份。
const unsent = $derived(model.post?.status === 'published' && model.dirty);

async function release(slug: string) {
	const confirmed = await ask({
		title: '去掉这条旧地址？',
		message: `发出去的旧链接 /posts/${slug}/ 会打不开，之后别的文章可以用这个地址。`,
		confirm: '去掉旧地址',
		danger: true,
	});
	if (confirmed && !(await model.releaseSlug(slug))) explain();
}
</script>

{#if slugs.length}
	<div class="former" role="group" aria-labelledby={`${uid}-label`} transition:fold>
		<p class="ui-label" id={`${uid}-label`}>旧地址</p>
		<ul {@attach flow}>
			{#each slugs as slug (slug)}
				<li out:leave>
					<code>{slug}</code>
					<Button variant="ghost" size="sm" icon={X} label={`去掉旧地址「${slug}」`} disabled={unsent || model.action.busy} onclick={() => release(slug)} />
				</li>
			{/each}
		</ul>
		{#if unsent}<p class="note" transition:fold>先更新或撤销本地修改，才能去掉。</p>{/if}
	</div>
{/if}

<style>
	.former {
		display: grid;
		gap: 0.35rem;
	}
	ul {
		display: grid;
		margin: 0;
		padding: 0;
		border-block-start: var(--rule);
		list-style: none;
	}
	li {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: var(--s-2);
		border-block-end: var(--rule);
	}
	code {
		min-inline-size: 0;
		overflow-wrap: anywhere;
		font-size: 0.875rem;
	}
	.note {
		color: var(--ink-soft);
		font-size: var(--fs--1);
	}
</style>
