<script lang="ts">
import { answerConfirm, confirmBox } from '../lib/state.svelte.ts';

let dialog: HTMLDialogElement;
$effect(() => {
	if (confirmBox.request && !dialog.open) dialog.showModal();
	else if (!confirmBox.request && dialog.open) dialog.close();
});
</script>

<dialog class="modal" bind:this={dialog} oncancel={() => answerConfirm(false)}>
	{#if confirmBox.request}
		<div class="modal-body">
			<h2>{confirmBox.request.title}</h2>
			<p class="soft">{confirmBox.request.body}</p>
			<div class="modal-actions">
				<button class="btn" onclick={() => answerConfirm(false)}>取消</button>
				<button
					class="btn primary"
					class:danger={confirmBox.request.danger}
					onclick={() => answerConfirm(true)}
				>
					{confirmBox.request.action}
				</button>
			</div>
		</div>
	{/if}
</dialog>
