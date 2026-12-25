import { cmsUrl } from '@bakablog/contract';
import type { Dependencies } from './deps.ts';

function isJson(value: string) {
	try {
		JSON.parse(value);
		return true;
	} catch {
		return false;
	}
}

/** 从环境变量读出配置。写错的在启动时就说清楚是哪一项，不带着错的设置跑起来。 */
export function configuration(env: NodeJS.ProcessEnv, port: number): Dependencies['config'] {
	const production = env.NODE_ENV === 'production';
	if (!env.CMS_PASSWORD_HASH) throw new Error('请配置管理员密码哈希 CMS_PASSWORD_HASH');
	if (production && !env.CMS_URL) throw new Error('生产环境请在 CMS_URL 填写后台的地址');
	const url = cmsUrl(env.CMS_URL || `http://localhost:${port}`);
	if (!url)
		throw new Error(
			'CMS_URL 不是后台的地址，要写成 https://cms.example.com 或 https://www.example.com/cms 这样',
		);
	if (production && !url.startsWith('https:')) throw new Error('CMS_URL 要用 https');
	const trustedProxyHops = Number(env.CMS_TRUSTED_PROXY_HOPS || 0);
	// 生产环境前面总有一层终止 HTTPS 的代理。漏填时所有读者共用一份投稿额度，也会被当成同一个来源处理。
	if (production && env.CMS_READER_ORIGIN && !(trustedProxyHops >= 1))
		throw new Error('开放读者投稿时，请在 CMS_TRUSTED_PROXY_HOPS 填写反向代理的层数，至少是 1');
	const hookOrigins = (env.CMS_DEPLOY_HOOK_ORIGINS ?? '')
		.split(',')
		.map((item) => item.trim())
		.filter(Boolean);
	for (const [i, item] of hookOrigins.entries()) {
		// 错误里不写原文：有人会把带密钥的完整钩子地址填进来。
		const problem = `CMS_DEPLOY_HOOK_ORIGINS 的第 ${i + 1} 项`;
		if (!URL.canParse(item) || new URL(item).origin !== item)
			throw new Error(
				`${problem}不是网站来源，要写成 https://hooks.example.com 这样，后面不带斜杠`,
			);
		if (production && !item.startsWith('https:')) throw new Error(`${problem}要用 https`);
	}
	const { CMS_DEPLOY_HOOK_TOKEN: hookToken, CMS_DEPLOY_HOOK_BODY: hookBody } = env;
	if (hookToken && !/^[\x21-\x7e]+$/u.test(hookToken))
		throw new Error('CMS_DEPLOY_HOOK_TOKEN 里混进了空格、换行或中文，检查是不是粘贴错了');
	if (hookBody && !isJson(hookBody))
		throw new Error('CMS_DEPLOY_HOOK_BODY 不是 JSON，要写成 {"ref":"master"} 这样');
	return {
		...(env.CMS_READER_ORIGIN && { readerOrigin: env.CMS_READER_ORIGIN }),
		...(env.CMS_COMMENT_HASH_KEY && { commentHashKey: env.CMS_COMMENT_HASH_KEY }),
		trustedProxyHops,
		commentLimit10m: Number(env.CMS_COMMENT_LIMIT_10M || 3),
		commentLimitDay: Number(env.CMS_COMMENT_LIMIT_DAY || 20),
		commentPendingLimit: Number(env.CMS_COMMENT_PENDING_LIMIT || 500),
		passwordHash: env.CMS_PASSWORD_HASH,
		url,
		production,
		hookOrigins,
		...(hookToken && { hookToken }),
		...(hookBody && { hookBody }),
		...(env.CMS_ADMIN_DIST && { staticDir: env.CMS_ADMIN_DIST }),
		...(env.CMS_MAX_UPLOAD_BYTES && { maxUploadBytes: Number(env.CMS_MAX_UPLOAD_BYTES) }),
	};
}
