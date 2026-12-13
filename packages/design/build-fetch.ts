import { EnvHttpProxyAgent } from 'undici';

// 仅构建下载使用，逐跳判断重定向目标。只有回环地址可以绕过系统代理。
const http = process.env.http_proxy || process.env.HTTP_PROXY;
const https = process.env.https_proxy || process.env.HTTPS_PROXY;
const dispatcher = new EnvHttpProxyAgent({
	httpProxy: http || https || '',
	httpsProxy: https || http || '',
	noProxy: 'localhost,127.0.0.1,[::1]',
});

export const buildFetch: typeof fetch = (input, init) => {
	const options = { ...init, dispatcher };
	return fetch(input, options);
};
