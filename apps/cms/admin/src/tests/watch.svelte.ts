import { guardUnsaved } from '../lib/leave-guard.svelte.ts';
import type { postEditor } from '../lib/post-editor.svelte.ts';

export function watchEditor(editor: ReturnType<typeof postEditor>) {
	return $effect.root(() => editor.watch());
}

export function watchGuard(unsaved: () => boolean) {
	return $effect.root(() => guardUnsaved(unsaved));
}
