/**
 * 读者表单共用的一套：提交中的状态、逐栏报错与结果提示。
 * 只有读者按下提交时才加载提交逻辑（含契约校验）并向 CMS 发请求。
 */
import type { SubmitKind, SubmitResult } from '../data/submit.ts';
import { say as write } from './say.ts';

type Status = Exclude<SubmitResult['status'], 'invalid'>;

interface Options {
	form: HTMLFormElement;
	kind: SubmitKind;
	values(text: (name: string) => string): Record<string, unknown>;
	fieldErrors: Record<string, string>;
	messages: Record<Status, string>;
	/** 表单里没有对应输入框的字段出错时由调用方处理，返回要显示的话。 */
	onOtherField?(field: string): string | undefined;
	onSuccess(): void;
}

export function setupForm(options: Options) {
	const { form } = options;
	const status = form.querySelector<HTMLElement>('[data-status]');
	const send = form.querySelector<HTMLButtonElement>('[data-send]');

	function say(text: string, tone?: 'ok' | 'error') {
		if (!status) return;
		write(status, text);
		if (tone) status.dataset.tone = tone;
		else delete status.dataset.tone;
	}

	function point(field: string | null) {
		const input = field && form.elements.namedItem(field);
		const text = field && options.fieldErrors[field];
		if (!field || !text || !(input instanceof HTMLElement))
			return (field && options.onOtherField?.(field)) || '有内容没通过检查，改一改再提交。';
		input.setAttribute('aria-invalid', 'true');
		input.focus();
		const slot = form.querySelector<HTMLElement>(`[data-error-for="${field}"]`);
		if (slot) slot.textContent = text;
		return '有一栏没填对，改好再提交。';
	}

	function clearErrors() {
		for (const input of form.querySelectorAll('[aria-invalid]'))
			input.removeAttribute('aria-invalid');
		for (const slot of form.querySelectorAll('[data-error-for]')) slot.textContent = '';
	}

	form.addEventListener('submit', async (event) => {
		event.preventDefault();
		if (form.ariaBusy === 'true') return;
		clearErrors();
		const data = new FormData(form);
		const label = send?.textContent ?? '';
		form.ariaBusy = 'true';
		if (send) {
			send.disabled = true;
			send.textContent = send.dataset.busy ?? label;
		}
		say('');
		try {
			const { submit } = await import('../data/submit.ts');
			const values = options.values((name) => String(data.get(name) ?? '').trim());
			const result = await submit(options.kind, form.dataset.endpoint || null, values);
			if (result.status === 'invalid') say(point(result.field), 'error');
			else {
				say(options.messages[result.status], result.status === 'success' ? 'ok' : 'error');
				if (result.status === 'success') {
					form.reset();
					options.onSuccess();
				}
			}
		} catch {
			say(options.messages.network, 'error');
		} finally {
			form.ariaBusy = null;
			if (send) {
				send.disabled = false;
				send.textContent = label;
			}
		}
	});
}
