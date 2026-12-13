<script lang="ts">
import { tokenScopeSchema } from '@bakablog/contract';
import { onMount } from 'svelte';
import Feedback from '../components/Feedback.svelte';
import { api } from '../lib/app.ts';
import { tokens } from '../lib/settings.svelte.ts';

const model = tokens(api);
onMount(() => {
	void model.list.load();
	return model.dismiss;
});
</script>

<Feedback task={model.action} />
{#if model.secret}
	<p>仅显示一次：<code>{model.secret}</code></p>
	<button onclick={model.dismiss}>关闭</button>
{:else}
	<fieldset disabled={model.action.busy}>
		<label>名称<input name="name" bind:value={model.form.name} /></label>
		<label>到期时间（本地）<input name="expiresAt" type="datetime-local" bind:value={model.form.expiresAt} /></label>
		{#each tokenScopeSchema.options as scope}
			<label><input name="scopes" type="checkbox" value={scope} bind:group={model.form.scopes} />{scope}</label>
		{/each}
		<button onclick={model.create}>创建令牌</button>
	</fieldset>
{/if}
<Feedback task={model.list} />
{#each model.list.items as item}
	<p>{item.name} {item.prefix} {item.scopes.join('、')} 到期：{item.expiresAt ?? '不限'} 最近使用：{item.lastUsedAt ?? '未使用'}
		<button disabled={model.action.busy} onclick={() => confirm('撤销令牌？') && model.remove(item.id)}>撤销</button>
	</p>
{/each}
