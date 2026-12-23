<script lang="ts">
import Field from './ui/Field.svelte';
import TagInput from './ui/TagInput.svelte';

/** 内容表单里的「标签」字段。逐个标签的错误按 tags.<序号> 定位到对应的那一枚。 */
let {
	value = $bindable(),
	error,
	suggestions = [],
}: { value: string[]; error?: string | undefined; suggestions?: string[] } = $props();
</script>

<Field label="标签" hint="用回车、逗号或顿号分开；点一枚标签可以拿回来改" {error}>
	<TagInput bind:value name="tags" {suggestions} />
</Field>
