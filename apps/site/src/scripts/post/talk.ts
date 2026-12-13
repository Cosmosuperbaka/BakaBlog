/**
 * 留言表单。只有读者按下「送出」时才加载提交逻辑（含契约校验）并向 CMS 发请求。
 */
import type { SubmitResult } from '../../data/submit.ts';

const fieldErrors: Record<string, string> = {
	nickname: '昵称要有 1 到 24 个字，不能只有空白。',
	website: '网址要以 http:// 或 https:// 开头，不超过 200 个字符。',
	body: '想说的话要有 1 到 2000 个字。',
};
const messages: Record<Exclude<SubmitResult['status'], 'invalid'>, string> = {
	success: '已收到。站主看过之后，留言就会出现在这里。',
	'rate-limited': '送得有点快，歇一会儿再试。内容还在。',
	closed: '这里刚刚关闭了留言，没能送出。',
	network: '没能连上留言服务，检查一下网络再试。内容还在，不会丢。',
};

export function setupTalk() {
	const form = document.querySelector<HTMLFormElement>('form[data-talk]');
	if (!form) return;
	const status = form.querySelector<HTMLElement>('[data-talk-status]');
	const send = form.querySelector<HTMLButtonElement>('[data-send]');
	const replying = form.querySelector<HTMLElement>('[data-replying]');
	const replyingText = form.querySelector<HTMLElement>('[data-replying-text]');
	let parentId: string | null = null;

	const say = (text: string, tone?: 'ok' | 'error') => {
		if (!status) return;
		status.textContent = text;
		if (tone) status.dataset.tone = tone;
		else delete status.dataset.tone;
	};
	const clearErrors = () => {
		for (const input of form.querySelectorAll('[aria-invalid]'))
			input.removeAttribute('aria-invalid');
		for (const slot of form.querySelectorAll<HTMLElement>('[data-error-for]'))
			slot.textContent = '';
	};
	const replyTo = (id: string | null, floor?: string) => {
		parentId = id;
		if (replying) replying.hidden = !id;
		if (replyingText) replyingText.textContent = id ? `回复第 ${floor} 楼` : '';
	};

	for (const button of document.querySelectorAll<HTMLButtonElement>('[data-reply]')) {
		button.hidden = false;
		button.addEventListener('click', () => {
			replyTo(button.dataset.reply ?? null, button.dataset.floor);
			form.scrollIntoView({
				block: 'center',
				behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth',
			});
			form.querySelector<HTMLTextAreaElement>('textarea')?.focus({ preventScroll: true });
		});
	}
	form.querySelector('[data-reply-cancel]')?.addEventListener('click', () => replyTo(null));

	form.addEventListener('submit', async (event) => {
		event.preventDefault();
		if (form.getAttribute('aria-busy') === 'true') return;
		clearErrors();
		const data = new FormData(form);
		const text = (name: string) => String(data.get(name) ?? '');
		form.setAttribute('aria-busy', 'true');
		if (send) {
			send.disabled = true;
			send.textContent = '正在送出…';
		}
		say('正在送出，请稍候。');
		try {
			const { submitComment } = await import('../../data/submit.ts');
			const result = await submitComment(form.dataset.endpoint || null, {
				postId: form.dataset.post || null,
				parentId,
				nickname: text('nickname'),
				website: text('website'),
				body: text('body'),
				subject: text('subject') as '',
			});
			if (result.status === 'invalid') {
				if (result.field === 'parentId') {
					replyTo(null);
					say('要回复的那条留言已经不在了，再送一次就是直接留言。', 'error');
				} else if (result.field && fieldErrors[result.field]) {
					const input = form.elements.namedItem(result.field);
					if (input instanceof HTMLElement) {
						input.setAttribute('aria-invalid', 'true');
						input.focus();
					}
					const slot = form.querySelector<HTMLElement>(`[data-error-for="${result.field}"]`);
					if (slot) slot.textContent = fieldErrors[result.field] ?? '';
					say('有一处没填对，改好再送出。', 'error');
				} else say('有内容没通过检查，改一改再送出。', 'error');
				return;
			}
			say(messages[result.status], result.status === 'success' ? 'ok' : 'error');
			if (result.status === 'success') {
				form.reset();
				replyTo(null);
			}
		} finally {
			form.removeAttribute('aria-busy');
			if (send) {
				send.disabled = false;
				send.textContent = '送出';
			}
		}
	});
	document.querySelector<HTMLElement>('[data-talk-noscript]')?.remove();
	form.hidden = false;
}
