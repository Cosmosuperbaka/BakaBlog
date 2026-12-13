<script lang="ts">
let { value = $bindable(), name = 'body' }: { value: string; name?: string } = $props();
let input: HTMLTextAreaElement;
export function locate(line: number) {
	const rows = input.value.split('\n');
	const start = rows.slice(0, line - 1).reduce((offset, row) => offset + row.length + 1, 0);
	input.focus();
	input.setSelectionRange(start, start + (rows[line - 1]?.length ?? 0));
}
</script>

<label>正文<textarea {name} bind:this={input} bind:value></textarea></label>
