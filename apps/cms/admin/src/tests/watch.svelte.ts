import { trackDirty } from '../components/system/dirty.svelte.ts';
import { guardUnsaved } from '../lib/leave-guard.svelte.ts';
import type { postEditor } from '../lib/post-editor.svelte.ts';

export function watchEditor(editor: ReturnType<typeof postEditor>) {
	return $effect.root(() => editor.watch());
}

export function watchGuard(unsaved: () => boolean) {
	return $effect.root(() => guardUnsaved(unsaved));
}

export function trackForm(initial: { text: string; fact: number }) {
	let form = $state<typeof initial | null>(initial);
	let tracker!: ReturnType<typeof trackDirty<typeof initial>>;
	const stop = $effect.root(() => {
		tracker = trackDirty(
			() => form,
			(value) => ({ text: value.text }),
		);
	});
	return {
		stop,
		tracker,
		get form() {
			return form as typeof initial;
		},
		replace(next: typeof initial) {
			form = next;
		},
	};
}
