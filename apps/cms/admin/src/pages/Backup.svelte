<script lang="ts">
import Feedback from '../components/Feedback.svelte';
import { api } from '../lib/app.ts';
import { backup } from '../lib/operations.svelte.ts';

const model = backup(api);
</script>

<Feedback task={model.task} />
<button disabled={model.task.busy} onclick={model.download}>下载整站备份</button>
