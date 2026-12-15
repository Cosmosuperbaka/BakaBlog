<script lang="ts">
import Feedback from '../../components/Feedback.svelte';
import Field from '../../components/ui/Field.svelte';
import Input from '../../components/ui/Input.svelte';
import type { Task } from '../../lib/state.svelte.ts';

// 表单里只有 title 一个字段有自己的显示位置。
let { task }: { task: Task } = $props();
</script>

<Feedback {task} quiet inline />
<Field label="标题" error={task.fields.title}>
	<Input name="title" />
</Field>
