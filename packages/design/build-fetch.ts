import { EnvHttpProxyAgent, interceptors } from 'undici';

const http = process.env.http_proxy || process.env.HTTP_PROXY;
const https = process.env.https_proxy || process.env.HTTPS_PROXY;

/**
 * 仅构建下载使用，逐跳判断重定向目标。只有回环地址可以绕过系统代理。
 * 一次构建要下几百个文件，不为其中一次断线、限流或服务器一时出错整个重来：隔一会儿再试，
 * 越隔越久；试完还不行，照样交出最后一次的回应。
 */
export function downloader(wait = 500): typeof fetch {
	const dispatcher = new EnvHttpProxyAgent({
		httpProxy: http || https || '',
		httpsProxy: https || http || '',
		noProxy: 'localhost,127.0.0.1,[::1]',
	}).compose(
		interceptors.retry({
			methods: ['GET', 'HEAD'],
			maxRetries: 3,
			minTimeout: wait,
			throwOnError: false,
		}),
	);
	return (input, init) => {
		const options = { ...init, dispatcher };
		return fetch(input, options);
	};
}

export const buildFetch = downloader();
