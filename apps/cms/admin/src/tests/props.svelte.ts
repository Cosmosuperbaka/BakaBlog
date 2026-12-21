/** 挂载之后还要改属性的组件测试用：返回的对象直接交给 mount，改它的字段组件就跟着更新。 */
export function liveProps<Props extends object>(initial: Props) {
	const props = $state(initial);
	return props;
}
