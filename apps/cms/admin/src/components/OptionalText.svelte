<script lang="ts">
let {
	label,
	name,
	value = $bindable(),
}: { label: string; name: string; value: string | null } = $props();
</script>

<label>{label}<input {name} bind:value={() => value ?? '', (next) => value = next || null} /></label>
