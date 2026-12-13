import { untrack } from 'svelte';

/**
 * 表单有没有改动：以表单被载入（或保存后被服务端回写）时的内容为基线，逐次比对。
 * 逻辑层每次读取和保存都会换掉整个表单对象，所以只在对象换掉时重取基线。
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
	return {
		get dirty() {
			const form = read();
			return form !== null && baseline !== null && JSON.stringify(form) !== baseline;
		},
	};
}
