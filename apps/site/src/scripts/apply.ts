import { setupForm } from './form.ts';

/** 友链申请：提交成功后表单换成一张回执，可以再填一份。 */
const form = document.querySelector<HTMLFormElement>('form[data-apply]');
const thanks = document.querySelector<HTMLElement>('[data-thanks]');
if (form && thanks) {
	const swap = (done: boolean) => {
		form.hidden = done;
		thanks.hidden = !done;
	};
	setupForm({
		form,
		kind: 'friend',
		values: (text) => ({
			name: text('name'),
			url: text('url'),
			avatarUrl: text('avatarUrl') || null,
			description: text('description'),
			email: text('email') || null,
			subject: text('subject'),
		}),
		fieldErrors: {
			name: '博客名称要有 1 到 40 个字。',
			url: '地址要以 http:// 或 https:// 开头，最多 200 个字符。',
			avatarUrl: '头像地址要以 http:// 或 https:// 开头，也可以留空。',
			description: '简介要有 1 到 120 个字。',
			email: '邮箱格式不对，也可以留空。',
		},
		messages: {
			success: '',
			'rate-limited': '提交得有点快，过一会儿再试。内容还在。',
			closed: '这里刚刚关闭了申请，没能提交。',
			'too-large': '内容太长了，删短一些再提交。',
			server: '这边出了点问题，没能收下。过一会儿再试，内容还在。',
			network: '没能连上，检查一下网络再试。内容还在。',
		},
		onSuccess() {
			swap(true);
			thanks.focus();
		},
	});
	thanks.querySelector('[data-again]')?.addEventListener('click', () => {
		swap(false);
		form.querySelector('input')?.focus();
	});
}
