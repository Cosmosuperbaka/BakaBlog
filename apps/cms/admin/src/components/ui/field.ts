import { getContext, setContext } from 'svelte';

/**
 * Field 把标签、说明、错误与里面的输入控件关联起来：控件从上下文取 id 与 aria 属性，
 * 页面只写 <Field label="…"><Input … /></Field>，不用自己配 id。
 */
export interface FieldLink {
	readonly id: string;
	readonly describedBy: string | undefined;
	readonly invalid: boolean;
	readonly required: boolean;
}

const key = Symbol('field');

export function provideField(link: FieldLink) {
	setContext(key, link);
}

export function useField(): FieldLink | undefined {
	return getContext<FieldLink | undefined>(key);
}
