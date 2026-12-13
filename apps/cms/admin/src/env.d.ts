/** vite.config.ts 在构建时生成的纹样，都是完整的内联 SVG 字符串。 */
declare module 'virtual:patterns' {
	export const moonIcon: string;
	export const streamFall: string;
}

interface ImportMetaEnv {
	/** 前台的地址，构建时由环境注入；不给就不显示「前台」链接。 */
	readonly VITE_SITE_URL?: string;
}
