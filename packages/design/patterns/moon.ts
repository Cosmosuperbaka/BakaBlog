/**
 * 主题切换按钮里的月相。日间是一弯淡月，夜间盈成满月。
 * 盈亏靠蒙版里一枚「影」的圆横移：影的位置由 --night 算出，切换主题时 transform 过渡，
 * 不需要脚本，也不重画路径。
 */

import { type Drawing, uid } from '../svg.ts';

export interface MoonOptions {
	/** 同一页里放了几枚月相时，用不同的 key 区分图里的 id。 */
	key?: string;
}

export function moon(options: MoonOptions = {}): Drawing {
	const key = options.key ?? 'moon';
	const shade = uid('moon', key, 'shade');
	// 蒙版里白色是留、黑色是去：这两个只表示透明度，不是画面上的颜色。
	const svg =
		`<svg xmlns="http://www.w3.org/2000/svg" class="pt-moon-icon" viewBox="0 0 32 32" aria-hidden="true" focusable="false">` +
		`<defs><mask id="${shade}"><circle cx="16" cy="16" r="11" fill="white"/><circle class="pt-moon-shade" cx="16" cy="16" r="11.6" fill="black"/></mask></defs>` +
		`<circle class="pt-moon-halo" cx="16" cy="16" r="14.5"/>` +
		`<circle class="pt-moon-dark" cx="16" cy="16" r="11"/>` +
		`<circle class="pt-moon-lit" cx="16" cy="16" r="11" mask="url(#${shade})"/>` +
		`</svg>`;
	return { svg, width: 32, height: 32 };
}
