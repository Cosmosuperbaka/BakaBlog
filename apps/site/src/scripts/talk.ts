import { setupForm } from './form.ts';

/** 留言表单与「回复」按钮。 */
export function setupTalk() {
	const form = document.querySelector<HTMLFormElement>('form[data-talk]');
	if (!form) return;
	const replying = form.querySelector<HTMLElement>('[data-replying]');
	const replyingText = form.querySelector<HTMLElement>('[data-replying-text]');
	let parentId: string | null = null;

	function replyTo(id: string | null, floor = '') {
		parentId = id;
		if (replying) replying.hidden = !id;
		// 取消时这一行还要收回去，字留到收完，不先清空。
		if (id && replyingText) replyingText.textContent = `回复第 ${floor} 楼`;
	}

	for (const button of document.querySelectorAll<HTMLButtonElement>('[data-reply]')) {
		button.addEventListener('click', () => {
			forget();
			replyTo(button.dataset.reply ?? null, button.dataset.floor);
			form.scrollIntoView({
				block: 'center',
				behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth',
			});
			form.querySelector('textarea')?.focus({ preventScroll: true });
		});
	}
	form.querySelector('[data-reply-cancel]')?.addEventListener('click', () => {
		forget();
		replyTo(null);
	});

	const forget = setupForm({
		form,
		kind: 'comment',
		values: (text) => ({
			postId: form.dataset.post || null,
			parentId,
			nickname: text('nickname'),
			website: text('website') || null,
			body: text('body'),
			subject: text('subject'),
		}),
		fieldErrors: {
			nickname: '昵称要有 1 到 24 个字。',
			website: '网址要以 http:// 或 https:// 开头，最多 200 个字符。',
			body: '想说的话要有 1 到 2000 个字。',
		},
		messages: {
			success: '收到了。我看过之后，它就会出现在这里。',
			'rate-limited': '提交得有点快，过一会儿再试。内容还在。',
			closed: '这里刚刚关闭了留言，没能提交。',
			'too-large': '内容太长了，删短一些再提交。',
			server: '这边出了点问题，没能收下。过一会儿再试，内容还在。',
			network: '没能连上，检查一下网络再试。内容还在。',
		},
		onOtherField(field) {
			if (field !== 'parentId') return;
			replyTo(null);
			return '要回复的那条留言已经不在了，再提交一次就是直接留言。';
		},
		onSuccess: () => replyTo(null),
	});
}
