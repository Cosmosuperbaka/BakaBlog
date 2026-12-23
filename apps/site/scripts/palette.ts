import { readFileSync } from 'node:fs';

const tokens = readFileSync(new URL(import.meta.resolve('@bakablog/design/tokens.css')), 'utf8');

/** 构建期画图要用的颜色，直接取自设计令牌，不另抄一份。 */
export function color(name: string) {
	const hex = '(#[\\da-f]{6})';
	const match = new RegExp(`--${name}: light-dark\\(${hex}, ${hex}\\)`).exec(tokens);
	if (!match?.[1] || !match[2]) throw new Error(`设计令牌里没有颜色 --${name}`);
	return { light: match[1], dark: match[2] };
}
