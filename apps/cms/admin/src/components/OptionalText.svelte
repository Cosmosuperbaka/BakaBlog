<script lang="ts">
import Field from './ui/Field.svelte';
import Input from './ui/Input.svelte';

/** 可以留空的单行文字：清空时提交 null，而不是空串。 */
let {
	label,
	name,
	value = $bindable(),
	hint,
	error,
	placeholder = '可不填',
}: {
	label: string;
	name: string;
	value: string | null;
	hint?: string | undefined;
	error?: string | undefined;
	placeholder?: string | undefined;
} = $props();
</script>

<Field {label} {hint} {error}>
	<Input {name} {placeholder} bind:value={() => value ?? '', (next) => (value = next ? String(next) : null)} />
</Field>
