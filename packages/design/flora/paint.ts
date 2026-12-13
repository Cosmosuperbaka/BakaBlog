/**
 * 折枝花的颜色。图里只写颜色的名字，写出时换成 CSS 变量（随页面主题变化）或写死的色值。
 * flora.css 里每个名字有一个 --fl-<名字> 变量，日夜两组取值与下面的 palettes 一一对应，测试会核对。
 */

/** 花色的色系。每个色系有三层：base 是瓣的本色，deep 是分染的深色，edge 是勾勒的线。 */
export const hues = ['white', 'pink', 'crimson', 'vermilion', 'purple', 'yellow'] as const;
export type Hue = (typeof hues)[number];

const hueKeys = hues.flatMap((h) => [h, `${h}-deep`, `${h}-edge`] as const);

export const colorKeys = [
	...hueKeys,
	/** 枝干与苔点。 */
	'bark',
	'moss',
	/** 叶的正面、分染、反面、勾勒，以及叶脉。 */
	'leaf',
	'leaf-deep',
	'leaf-back',
	'leaf-edge',
	'vein',
	/** 草本的茎。 */
	'stem',
	/** 花萼：梅、杏的红褐萼，与绿萼。 */
	'calyx',
	'calyx-green',
	/** 花药与花丝。 */
	'gold',
	'filament',
	/** 金线白描：线与纸。 */
	'line',
	'ground',
] as const;
export type ColorKey = (typeof colorKeys)[number];

/** 写死色值时用的调色板：每个颜色名对应一个能被 resvg 直接读懂的色值。 */
export type FloraPalette = Readonly<Record<ColorKey, string>>;

const day: FloraPalette = {
	white: '#fbf8ef',
	'white-deep': '#e2e3cc',
	'white-edge': '#8f8670',
	pink: '#efbcbc',
	'pink-deep': '#d87582',
	'pink-edge': '#9c4553',
	crimson: '#b8323a',
	'crimson-deep': '#82192a',
	'crimson-edge': '#5a0f18',
	vermilion: '#e8603a',
	'vermilion-deep': '#c13c22',
	'vermilion-edge': '#7a2314',
	purple: '#9a5688',
	'purple-deep': '#62285a',
	'purple-edge': '#3e1638',
	yellow: '#eac047',
	'yellow-deep': '#c0861c',
	'yellow-edge': '#7d5a10',
	bark: '#3b2b1f',
	moss: '#24331f',
	leaf: '#2e7a64',
	'leaf-deep': '#1c5646',
	'leaf-back': '#79a585',
	'leaf-edge': '#173f34',
	vein: '#d9c88c',
	stem: '#4d7449',
	calyx: '#6e2a22',
	'calyx-green': '#4f7d4b',
	gold: '#e3b23c',
	filament: '#f2e3b3',
	line: '#e8d394',
	ground: '#1b2856',
};

const night: FloraPalette = {
	white: '#d9d4c4',
	'white-deep': '#b4b6a4',
	'white-edge': '#f1ebd8',
	pink: '#c98d92',
	'pink-deep': '#a65a66',
	'pink-edge': '#eec8c6',
	crimson: '#ab4448',
	'crimson-deep': '#7a2731',
	'crimson-edge': '#e6a49c',
	vermilion: '#c9603f',
	'vermilion-deep': '#9c3f2b',
	'vermilion-edge': '#f2b8a0',
	purple: '#8c5a86',
	'purple-deep': '#5e3459',
	'purple-edge': '#d2abca',
	yellow: '#d0a849',
	'yellow-deep': '#a17a24',
	'yellow-edge': '#efd795',
	bark: '#9c8662',
	moss: '#5b6a4c',
	leaf: '#3f7d68',
	'leaf-deep': '#2a5a4b',
	'leaf-back': '#6f9a82',
	'leaf-edge': '#a2cdb8',
	vein: '#c9ced6',
	stem: '#5c8060',
	calyx: '#7d3b33',
	'calyx-green': '#5c8060',
	gold: '#d9b45a',
	filament: '#d6cba6',
	line: '#d9dce4',
	ground: '#16224a',
};

/** 现成的调色板：日间与夜间。白描模式用其中的 line 与 ground。 */
export const palettes: { readonly day: FloraPalette; readonly night: FloraPalette } = {
	day,
	night,
};

export type Colors = 'vars' | FloraPalette;

/** 颜色名在图里的写法。 */
export function paint(key: ColorKey, colors: Colors): string {
	return colors === 'vars' ? `var(--fl-${key})` : colors[key];
}

export const hueKey = (hue: Hue, layer: 'base' | 'deep' | 'edge'): ColorKey =>
	(layer === 'base' ? hue : `${hue}-${layer}`) as ColorKey;
