/**
 * 分享图要写死色值，但色值只在 tokens.css 里维护一份：调用方把 tokens.css 的文本交进来，
 * 这里取出 `--名字: light-dark(日间, 夜间)` 与 `--名字: #色值` 两种写法的颜色。
 * 不读文件，前台与管理界面的打包里也能用。
 */

export type Scheme = 'light' | 'dark';

/** 颜色令牌名（不带 --）到色值。 */
export type Palette = Readonly<Record<string, string>>;

const hex = '#[0-9a-fA-F]{3,8}';

export function readPalette(tokensCss: string, scheme: Scheme): Palette {
	const out: Record<string, string> = {};
	const pair = new RegExp(`--([\\w-]+):\\s*light-dark\\(\\s*(${hex})\\s*,\\s*(${hex})\\s*\\)`, 'g');
	for (const [, name, light, dark] of tokensCss.matchAll(pair)) {
		out[name as string] = (scheme === 'light' ? light : dark) as string;
	}
	const plain = new RegExp(`--([\\w-]+):\\s*(${hex})\\s*;`, 'g');
	for (const [, name, value] of tokensCss.matchAll(plain)) out[name as string] ??= value as string;
	return out;
}

/** 取一个颜色；令牌里没有时直接报错，不拿别的颜色顶替。 */
export function pick(palette: Palette, name: string): string {
	const value = palette[name];
	if (value === undefined) throw new Error(`tokens.css 里没有颜色令牌 --${name}`);
	return value;
}
