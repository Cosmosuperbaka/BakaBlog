import { admin } from '../../lib/app.ts';
import { toast } from '../ui/overlays.svelte.ts';

/** 「重新构建前台」的两处入口共用：平台收没收下都说一声。请求没送到后台的，按钮旁边另有说明。 */
export async function rebuild() {
	if (!(await admin.deploy.trigger())) return;
	const result = admin.deploy.last;
	if (!result) return;
	if (result.ok) toast('平台已接受，正在构建');
	else toast(`钩子请求失败：${result.message}`, 'danger');
}
