/**
 * 离页拦截的登记处：页面只声明“现在有没有未保存的改动”，
 * 关标签页、刷新与应用内跳转由 admin 统一在登记处查询后确认。
 * 放在 lib 是因为 admin 模型要读它；它不含业务逻辑，只是个界面用的登记表。
 */
const sources = new Set<() => boolean>();

export const leaveMessage = '有未保存的修改，确定离开？';

/** 在组件初始化时调用；组件销毁时自动注销。 */
export function guardUnsaved(unsaved: () => boolean) {
	$effect(() => {
		sources.add(unsaved);
		return () => {
			sources.delete(unsaved);
		};
	});
}

export function hasUnsaved() {
	for (const unsaved of sources) if (unsaved()) return true;
	return false;
}
