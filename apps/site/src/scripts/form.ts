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

/** 只写了域名的网址补上协议，读者多半就是这个意思。 */
function complete(input: HTMLInputElement) {
	const value = input.value.trim();
	if (value && !/^[a-z][a-z\d+.-]*:/iu.test(value)) input.value = `https://${value}`;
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

	const slot = (field: string) => form.querySelector(`[data-error-for="${CSS.escape(field)}"]`);

	/** 没填对的各栏都标出来，焦点落在第一处。 */
	function point(fields: string[]) {
		let marked = 0;
		let other: string | undefined;
		for (const field of fields) {
			const input = form.elements.namedItem(field);
			const text = options.fieldErrors[field];
			if (!text || !(input instanceof HTMLElement)) {
				other ??= options.onOtherField?.(field);
				continue;
			}
			input.setAttribute('aria-invalid', 'true');
			if (!marked++) input.focus();
			const place = slot(field);
			if (place) place.textContent = text;
		}
		if (marked) return `有${marked > 1 ? ` ${marked} ` : '一'}栏没填对，改好再提交。`;
		return other ?? '有内容没通过检查，改一改再提交。';
	}

	function clear(input: Element) {
		input.removeAttribute('aria-invalid');
		const place = slot(input.getAttribute('name') ?? '');
		if (place) place.textContent = '';
	}
	function clearErrors() {
		for (const input of form.querySelectorAll('[aria-invalid]')) clear(input);
	}

	// 动手改了就不再说它错，最后一处也改过时连总的那句一起收走。
	form.addEventListener('input', ({ target }) => {
		if (!(target instanceof Element) || !target.hasAttribute('aria-invalid')) return;
		clear(target);
		if (!form.querySelector('[aria-invalid]')) say('');
	});
	const links = [...form.querySelectorAll<HTMLInputElement>('input[type="url"]')];
	for (const input of links) input.addEventListener('change', () => complete(input));

	form.addEventListener('submit', async (event) => {
		event.preventDefault();
		if (form.ariaBusy === 'true') return;
		clearErrors();
		links.forEach(complete);
		const data = new FormData(form);
		const label = send?.textContent ?? '';
		form.ariaBusy = 'true';
		if (send) {
			// 真的禁用会让按钮失去焦点，键盘读者就得从头找起；重复提交已经由 aria-busy 挡住。
			send.ariaDisabled = 'true';
			send.textContent = send.dataset.busy ?? label;
		}
		say('');
		try {
			const { submit } = await import('../data/submit.ts');
			const values = options.values((name) => String(data.get(name) ?? '').trim());
			const result = await submit(options.kind, form.dataset.endpoint || null, values);
			if (result.status === 'invalid') say(point(result.fields), 'error');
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
				send.ariaDisabled = null;
				send.textContent = label;
			}
		}
	});

	/** 换了要做的事，上一次的结果不再留着。 */
	return () => {
		clearErrors();
		say('');
	};
}
