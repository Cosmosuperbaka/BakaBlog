import { untrack } from 'svelte';
import { guardUnsaved } from '../../lib/leave-guard.svelte.ts';

/**
 * 表单有没有改动：以表单被载入（或保存后被服务端回写）时的内容为基线，逐次比对。
 * 逻辑层每次读取和保存都会换掉整个表单对象，所以只在对象换掉时重取基线。
 * 同时把“有没有改动”登记给离页拦截：关标签页、刷新、应用内跳转都会先确认。
 * 必须在组件初始化时调用，因为里面用了 $effect。
 */
export function trackDirty<Form extends object>(
	read: () => Form | null,
	/** 只比对表单里会被提交的部分；不给就比对整个对象。 */
	project: (form: Form) => unknown = (form) => form,
) {
	let baseline = $state<string | null>(null);
	// 基线只在“表单对象被换掉”时重取。页面里 bind 到表单字段会让这个 effect 因为模型对象被标脏而重跑，
	// 所以不能只靠依赖追踪：必须再比对对象本身，同一个对象就不动基线，否则每次输入都会把基线一起带走。
	let current: Form | null | undefined;
	$effect(() => {
		const form = read();
		untrack(() => {
			if (form === current) return;
			current = form;
			baseline = form ? JSON.stringify(project(form)) : null;
		});
	});
	const tracker = {
		get dirty() {
			const form = read();
			return form !== null && baseline !== null && JSON.stringify(project(form)) !== baseline;
		},
	};
	guardUnsaved(() => tracker.dirty);
	return tracker;
}
