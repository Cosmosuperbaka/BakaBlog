import type { z } from 'zod';

const required: Record<string, string> = {
	name: '请填写名字',
	title: '请填写标题',
	body: '请填写正文',
	slug: '请填写网址里的名字',
	url: '请填写网址',
	mediaId: '请选择图片',
	password: '请填写密码',
	label: '请填写链接名称',
	siteId: '请填写站点标识',
	tags: '请填写标签',
	category: '请选择分类',
	categories: '请至少留一个分类',
};

// 只改默认提示，长度和数量直接取自触发校验的规则。
export const inputError: z.core.$ZodErrorMap = (issue) => {
	const field = issue.path?.findLast((key) => typeof key === 'string') ?? '';
	const prompt = Object.hasOwn(required, field) ? required[field] : undefined;
	const empty = prompt ?? '请填写这一项';
	switch (issue.code) {
		case 'too_small':
			if (issue.origin === 'string' && issue.minimum === 1 && issue.inclusive) return empty;
			if (issue.origin === 'array' && issue.inclusive)
				return field === 'scopes'
					? `请至少选择 ${issue.minimum} 项权限`
					: (prompt ?? `请至少选择 ${issue.minimum} 项`);
			if (issue.origin === 'number')
				return `${issue.inclusive ? '不能小于' : '要大于'} ${issue.minimum}`;
			break;
		case 'too_big':
			if (issue.origin === 'string' && issue.inclusive && !issue.exact)
				return `最多 ${issue.maximum} 个字`;
			if (issue.origin === 'array' && issue.inclusive) return `最多 ${issue.maximum} 项`;
			if (issue.origin === 'number')
				return `${issue.inclusive ? '不能大于' : '要小于'} ${issue.maximum}`;
			break;
		case 'invalid_format':
			if (
				issue.format === 'url' ||
				(issue.format === 'regex' && ['website', 'url', 'avatarUrl'].includes(field))
			) {
				if (!issue.input?.trim()) return empty;
				// 带 note 的是地址本身没写坏，只是开头不合要求。
				if (issue.format === 'url' && !issue.note) return '网址格式不对，例如 https://example.com';
				return issue.pattern?.includes('mailto')
					? '网址要以 https:// 开头，邮箱要以 mailto: 开头'
					: '网址要以 http:// 或 https:// 开头';
			}
			if (issue.format === 'regex' && field === 'slug')
				return issue.input ? '请用小写字母或数字，词之间可以用一个连字符连接' : empty;
			if (issue.format === 'datetime') return '请填写有效的日期和时间';
			break;
		case 'invalid_type':
			if (issue.input === undefined && prompt) return prompt;
			if (issue.expected === 'int') return '请填写整数';
			if (issue.expected === 'number') return '请填写数字';
			break;
	}
};
