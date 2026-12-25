import { cmsUrl } from '@bakablog/contract';

/** 环境变量里填的 CMS 地址，没填时没有。写错了当场说清楚，不等到请求时才报看不懂的错。 */
export function configuredCms() {
	const { CMS_URL } = process.env;
	if (!CMS_URL) return;
	const url = cmsUrl(CMS_URL);
	if (!url)
		throw new Error(
			'CMS_URL 不是 CMS 的地址，要写成 https://cms.example.com 或 https://www.example.com/cms 这样',
		);
	return url;
}
