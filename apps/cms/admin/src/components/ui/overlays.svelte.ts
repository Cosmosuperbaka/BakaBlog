/**
 * 确认框与轻提示的全局队列。宿主组件（Confirmer、Toaster）在外壳里各挂一次，
 * 页面只调用这里的函数：
 *   if (await ask({ title: '删除这篇文章？', danger: true, confirm: '删除' })) …
 *   toast('已保存');  toast('部署失败', 'danger');
 */

export interface Ask {
	title: string;
	/** 后果说明：会发生什么、能不能撤销。 */
	message?: string | undefined;
	/** 确认按钮的字，写清按下去会发生什么，例如「永久删除」。 */
	confirm?: string | undefined;
	cancel?: string | undefined;
	danger?: boolean | undefined;
}

// raw：深层代理会让 pending === entry 恒为假，回答之后对话框就关不上了。
let pending = $state.raw<(Ask & { settle(answer: boolean): void }) | null>(null);

/** 弹出确认框，用户确认时得到 true。新的确认会把还没回答的那个当作取消。 */
export function ask(question: Ask): Promise<boolean> {
	pending?.settle(false);
	return new Promise((resolve) => {
		const entry = {
			...question,
			settle(answer: boolean) {
				if (pending === entry) pending = null;
				resolve(answer);
			},
		};
		pending = entry;
	});
}

export const confirmation = {
	get current() {
		return pending;
	},
};

export type Tone = 'ok' | 'info' | 'warn' | 'danger';
export interface Toast {
	id: number;
	message: string;
	tone: Tone;
}

let toasts = $state<Toast[]>([]);
let sequence = 0;

/** 轻提示：几秒后自己消失；出错的多停一会儿。返回关闭函数。 */
export function toast(message: string, tone: Tone = 'ok') {
	const id = ++sequence;
	toasts.push({ id, message, tone });
	// 同时最多留四条，旧的先走。
	if (toasts.length > 4) toasts.splice(0, toasts.length - 4);
	return () => dismissToast(id);
}

export function dismissToast(id: number) {
	const index = toasts.findIndex((item) => item.id === id);
	if (index >= 0) toasts.splice(index, 1);
}

export const toaster = {
	get items() {
		return toasts;
	},
};
