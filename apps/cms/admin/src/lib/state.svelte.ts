// 全局界面状态：登录会话、路由、提示条、确认框。

export const session = $state<{ authenticated: boolean | null }>({ authenticated: null });

// ── 路由 ───────────────────────────────────────────────
export const route = $state({ path: location.pathname, search: location.search });

/** 有未保存改动的页面在这里登记，离开前会问一句。 */
let leaveGuard: (() => boolean) | null = null;
export function guardLeave(hasUnsaved: (() => boolean) | null) {
	leaveGuard = hasUnsaved;
}
const mayLeave = () => !leaveGuard?.() || window.confirm('还有没保存的改动，确定离开吗？');

function sync() {
	route.path = location.pathname;
	route.search = location.search;
}

export function navigate(to: string, options: { replace?: boolean; force?: boolean } = {}) {
	if (!options.force && !mayLeave()) return;
	leaveGuard = null;
	if (options.replace) history.replaceState(null, '', to);
	else history.pushState(null, '', to);
	sync();
	window.scrollTo(0, 0);
}

window.addEventListener('popstate', sync);
window.addEventListener('beforeunload', (event) => {
	if (leaveGuard?.()) event.preventDefault();
});

// ── 提示条 ─────────────────────────────────────────────
export interface Toast {
	id: number;
	kind: 'ok' | 'error';
	text: string;
}
export const toasts = $state<Toast[]>([]);
let nextToast = 1;

export function toast(text: string, kind: Toast['kind'] = 'ok') {
	const id = nextToast++;
	toasts.push({ id, kind, text });
	setTimeout(
		() => {
			const index = toasts.findIndex((item) => item.id === id);
			if (index >= 0) toasts.splice(index, 1);
		},
		kind === 'error' ? 6000 : 2800,
	);
}

// ── 确认框 ─────────────────────────────────────────────
export interface ConfirmRequest {
	title: string;
	body: string;
	action: string;
	danger?: boolean;
}
export const confirmBox = $state<{
	request: ConfirmRequest | null;
	resolve: ((ok: boolean) => void) | null;
}>({ request: null, resolve: null });

export function confirm(request: ConfirmRequest): Promise<boolean> {
	return new Promise((resolve) => {
		confirmBox.request = request;
		confirmBox.resolve = resolve;
	});
}
export function answerConfirm(ok: boolean) {
	confirmBox.resolve?.(ok);
	confirmBox.request = null;
	confirmBox.resolve = null;
}
