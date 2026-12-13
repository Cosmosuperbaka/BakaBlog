<script lang="ts">
import Feedback from '../components/Feedback.svelte';
import { admin } from '../lib/app.ts';
</script>

<form onsubmit={(event) => { event.preventDefault(); void admin.login(); }}>
	<label>密码<input name="password" type="password" autocomplete="current-password" bind:value={admin.password} /></label>
	<button disabled={admin.auth.busy}>登录</button>
</form>
<Feedback task={admin.auth} />
