import type { postEditor } from '../lib/post-editor.svelte.ts';

export function watchEditor(editor: ReturnType<typeof postEditor>) {
	return $effect.root(() => editor.watch());
}
