import { EnvHttpProxyAgent } from 'undici';

// 仅构建下载使用，逐跳判断重定向目标。只有回环地址可以绕过系统代理。
const dispatcher = new EnvHttpProxyAgent({
	httpProxy:
		process.env.http_proxy ||
		process.env.HTTP_PROXY ||
		process.env.https_proxy ||
		process.env.HTTPS_PROXY ||
		'',
	noProxy: 'localhost,127.0.0.1,[::1]',
});

export const buildFetch: typeof fetch = (input, init) => {
	const options = { ...init, dispatcher };
	return fetch(input, options);
};
