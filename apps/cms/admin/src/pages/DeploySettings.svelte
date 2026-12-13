<script lang="ts">
import { onMount } from 'svelte';
import Feedback from '../components/Feedback.svelte';
import OptionalText from '../components/OptionalText.svelte';
import { api } from '../lib/app.ts';
import { deploySettings } from '../lib/settings.svelte.ts';

const model = deploySettings(api);
onMount(() => {
	void model.load();
});
</script>

<Feedback task={model.task} />
{#if model.form}
	<fieldset disabled={model.task.busy}>
		<OptionalText name="hookUrl" label="部署钩子" bind:value={model.form.hookUrl} />
		<label><input type="checkbox" name="autoDeploy" bind:checked={model.form.autoDeploy} />自动部署</label>
		<button onclick={model.save}>保存</button>
	</fieldset>
	{#if model.saved}<p>已保存</p>{/if}
{:else if model.task.error}<button onclick={model.load}>重试</button>{/if}
