import { untrack } from 'svelte';
import { guardUnsaved } from '../../lib/leave-guard.svelte.ts';

/**
 * 表单有没有改动：以表单被载入（或保存后被服务端回写）时的内容为基线，逐次比对。
 * 逻辑层每次读取和保存都会换掉整个表单对象，所以只在对象换掉时重取基线。
 * 同时把“有没有改动”登记给离页拦截：关标签页、刷新、应用内跳转都会先确认。
 * 必须在组件初始化时调用，因为里面用了 $effect。
 */
export function trackDirty<Form extends object>(read: () => Form | null) {
	let baseline = $state<string | null>(null);
	$effect(() => {
		const form = read();
		untrack(() => {
			baseline = form ? JSON.stringify(form) : null;
		});
	});
	const tracker = {
		get dirty() {
			const form = read();
			return form !== null && baseline !== null && JSON.stringify(form) !== baseline;
		},
	};
	guardUnsaved(() => tracker.dirty);
	return tracker;
}
