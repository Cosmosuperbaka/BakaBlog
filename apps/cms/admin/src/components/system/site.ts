import type { License } from '@bakablog/contract';

/** 授权方式的中文名；reserved 之外都是知识共享协议 4.0。 */
export const licenseOptions: { value: License; label: string }[] = [
	{ value: 'reserved', label: '保留所有权利' },
	{ value: 'cc-by', label: 'CC BY 署名' },
	{ value: 'cc-by-sa', label: 'CC BY-SA 署名-相同方式共享' },
	{ value: 'cc-by-nd', label: 'CC BY-ND 署名-禁止演绎' },
	{ value: 'cc-by-nc', label: 'CC BY-NC 署名-非商业性使用' },
	{ value: 'cc-by-nc-sa', label: 'CC BY-NC-SA 署名-非商业-相同方式' },
	{ value: 'cc-by-nc-nd', label: 'CC BY-NC-ND 署名-非商业-禁止演绎' },
	{ value: 'cc0', label: 'CC0 放弃权利' },
];

export const providerOptions = [
	{ value: 'umami' as const, label: 'Umami' },
	{ value: 'plausible' as const, label: 'Plausible' },
];

export const verificationLabels = {
	google: 'Google 验证码',
	bing: 'Bing 验证码',
	baidu: '百度验证码',
};
