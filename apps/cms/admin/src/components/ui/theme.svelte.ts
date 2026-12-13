/**
 * 昼夜：不手动选择时跟随系统；手动选过就记住。
 * 首屏的 data-theme 由 public/theme.js 在绘制前写上（CSP 不许内联脚本），两处用同一个存储键。
 */

export type Scheme = 'light' | 'dark';
const KEY = 'bakablog-theme';

const system = window.matchMedia('(prefers-color-scheme: dark)');

function stored(): Scheme | null {
	try {
		const value = localStorage.getItem(KEY);
		return value === 'light' || value === 'dark' ? value : null;
	} catch {
		return null;
	}
}

let chosen = $state<Scheme | null>(stored());
let prefersDark = $state(system.matches);
system.addEventListener('change', (event) => {
	prefersDark = event.matches;
});

export const theme = {
	/** 当前实际生效的昼夜。 */
	get scheme(): Scheme {
		return chosen ?? (prefersDark ? 'dark' : 'light');
	},
	/** 手动选择；为 null 表示跟随系统。 */
	get chosen() {
		return chosen;
	},
	set(next: Scheme | null) {
		chosen = next;
		const root = document.documentElement;
		if (next) root.dataset.theme = next;
		else delete root.dataset.theme;
		try {
			if (next) localStorage.setItem(KEY, next);
			else localStorage.removeItem(KEY);
		} catch {
			// 隐私模式下存不了：本次会话内照样切换，只是不记住。
		}
	},
	/** 在昼夜之间切换；切到与系统一致时回到跟随系统，系统再变时界面也跟着变。 */
	toggle() {
		const next: Scheme = this.scheme === 'dark' ? 'light' : 'dark';
		this.set(next === (prefersDark ? 'dark' : 'light') ? null : next);
	},
};
