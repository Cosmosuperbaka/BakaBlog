import { createHash, createHmac, randomUUID } from 'node:crypto';
import { type Zippable, zipSync } from 'fflate';

/**
 * 把产物发到阿里云 ESA Pages：传成一个新版本，等平台处理完再切过去，切换之前读者看到的还是旧的。
 *
 * 没用官方的命令行工具：它不清理旧版本，攒满套餐给的个数就再也发不上去；
 * 它还带着三百多个依赖，不适合和能改线上的密钥放在一起。
 */

export interface Key {
	id: string;
	secret: string;
}

interface Version {
	CodeVersion: string;
	CreateTime: string;
}

interface Routine {
	Envs?: { CodeDeploy?: { CodeVersions?: { CodeVersion: string }[] } }[];
}

interface Upload {
	CodeVersion: string;
	OssPostConfig: {
		OSSAccessKeyId: string;
		Signature: string;
		Url: string;
		Key: string;
		Policy: string;
		XOssSecurityToken: string;
	};
}

type Params = Record<string, string>;

const endpoint = 'esa.cn-hangzhou.aliyuncs.com';
/** 除了正在用的，再留几个最近的，出了问题能在控制台里切回去。 */
const spare = 3;
/** 平台处理一个版本通常几秒就好，五分钟还没好就是出了问题。 */
const patience = 300;

/** 过一会儿可能就好的拒绝：限流、平台自己出错、上一次发布还没收尾。 */
const passing = /^(?:Throttling|Internal|ServiceUnavailable|UserOperationStatusIsLocked)/u;

const sha256 = (data: string) => createHash('sha256').update(data).digest('hex');
/** 签名要求的编码比 encodeURIComponent 多转几个符号。 */
const encode = (text: string) =>
	encodeURIComponent(text).replace(
		/[!'()*]/gu,
		(mark) => `%${mark.charCodeAt(0).toString(16).toUpperCase()}`,
	);
const pairs = (params: Params) =>
	Object.entries(params)
		.sort(([a], [b]) => (a < b ? -1 : 1))
		.map(([name, value]) => `${encode(name)}=${encode(value)}`)
		.join('&');

/** 按阿里云 V3 的规则给请求签名。时间与随机数可以指定，测试才比得出固定的结果。 */
export function sign(
	action: string,
	{ method, query = {}, form }: { method: 'GET' | 'POST'; query?: Params; form?: Params },
	key: Key,
	{ now = new Date(), nonce = randomUUID() as string } = {},
) {
	const body = form && pairs(form);
	const digest = sha256(body ?? '');
	const headers: Record<string, string> = {
		...(body !== undefined && { 'content-type': 'application/x-www-form-urlencoded' }),
		host: endpoint,
		'x-acs-action': action,
		'x-acs-content-sha256': digest,
		'x-acs-date': now.toISOString().replace(/\.\d+Z$/u, 'Z'),
		'x-acs-signature-nonce': nonce,
		'x-acs-version': '2024-09-10',
	};
	const names = Object.keys(headers).join(';');
	const lines = Object.entries(headers).map(([name, value]) => `${name}:${value}`);
	const search = pairs(query);
	const request = [method, '/', search, ...lines, '', names, digest].join('\n');
	const signature = createHmac('sha256', key.secret)
		.update(`ACS3-HMAC-SHA256\n${sha256(request)}`)
		.digest('hex');
	return {
		url: `https://${endpoint}/${search && `?${search}`}`,
		method,
		body,
		headers: {
			...headers,
			accept: 'application/json',
			authorization: `ACS3-HMAC-SHA256 Credential=${key.id},SignedHeaders=${names},Signature=${signature}`,
		},
	};
}

/** 平台拒绝了请求，code 是它给的错误代码。 */
class Refused extends Error {
	readonly code: string;
	constructor(action: string, status: number, code: string, message: string) {
		super(`${action} 没有成功（${status} ${code}）：${message}`);
		this.code = code;
	}
}

interface Dependencies {
	fetch: typeof fetch;
	wait: (seconds: number) => Promise<void>;
	log: (line: string) => void;
}

function platform(key: Key, { fetch, wait }: Dependencies) {
	/** 没连上、超时和暂时的拒绝隔一会儿再试，别的拒绝再试也没用，直接报出来。 */
	async function patiently<T>(attempt: () => Promise<T>): Promise<T> {
		for (const pause of [2, 10]) {
			try {
				return await attempt();
			} catch (error) {
				if (error instanceof Refused && !passing.test(error.code)) throw error;
				await wait(pause);
			}
		}
		return attempt();
	}
	return {
		call: <T>(action: string, request: Parameters<typeof sign>[1]) =>
			patiently(async () => {
				const { url, ...init } = sign(action, request, key);
				const response = await fetch(url, { ...init, signal: AbortSignal.timeout(30_000) });
				const answer = await response.json();
				if (!response.ok)
					throw new Refused(action, response.status, answer.Code ?? '', answer.Message ?? '');
				return answer as T;
			}),
		upload: ({ OssPostConfig: post }: Upload, file: Uint8Array<ArrayBuffer>) =>
			patiently(async () => {
				const form = new FormData();
				form.append('OSSAccessKeyId', post.OSSAccessKeyId);
				form.append('Signature', post.Signature);
				form.append('x-oss-security-token', post.XOssSecurityToken);
				form.append('policy', post.Policy);
				form.append('key', post.Key);
				form.append('file', new Blob([file]));
				const response = await fetch(post.Url, {
					method: 'POST',
					body: form,
					signal: AbortSignal.timeout(300_000),
				});
				await response.body?.cancel();
				if (!response.ok) throw new Error(`上传产物没有成功（${response.status}）`);
			}),
	};
}

export async function publish(
	project: string,
	files: Record<string, Uint8Array>,
	{ key, note, ...deps }: Dependencies & { key: Key; note: string },
) {
	const { call, upload } = platform(key, deps);
	const named = { Name: project };
	const active = await call<Routine>('GetRoutine', { method: 'GET', query: named }).then(
		({ Envs = [] }) =>
			Envs.flatMap(({ CodeDeploy }) => CodeDeploy?.CodeVersions ?? []).map((v) => v.CodeVersion),
		async (error): Promise<string[]> => {
			if (!(error instanceof Refused && error.code === 'RoutineNotExist')) throw error;
			const query = { ...named, HasAssets: 'true' };
			await call('CreateRoutine', { method: 'GET', query });
			deps.log(`平台上还没有 ${project} 这个项目，已经新建`);
			return [];
		},
	);
	const remove = (CodeVersion: string) =>
		call('DeleteRoutineCodeVersion', { method: 'GET', query: { ...named, CodeVersion } });

	const { CodeVersions: versions = [] } = await call<{ CodeVersions?: Version[] }>(
		'ListRoutineCodeVersions',
		{ method: 'POST', form: { ...named, PageNumber: '1', PageSize: '20' } },
	);
	const idle = versions
		.filter((version) => !active.includes(version.CodeVersion))
		.sort((a, b) => Date.parse(b.CreateTime) - Date.parse(a.CreateTime));
	for (const { CodeVersion } of idle.slice(spare)) await remove(CodeVersion);

	const created = await call<Upload>('CreateRoutineWithAssetsCodeVersion', {
		method: 'POST',
		form: {
			...named,
			CodeDescription: note,
			DeployEnv: 'production',
			// 没有对应的页面时回产物里的 404.html，状态码也是 404。
			ConfOptions: JSON.stringify({ NotFoundStrategy: '404Page' }),
		},
	});
	const version = { ...named, CodeVersion: created.CodeVersion };
	try {
		const entries: Zippable = {};
		for (const [path, data] of Object.entries(files)) entries[`assets/${path}`] = data;
		await upload(created, zipSync(entries));
		for (let waited = 0, ready = false; !ready; waited += 2) {
			if (waited > patience) throw new Error('平台一直没有处理完产物');
			await deps.wait(2);
			const { Status } = await call<{ Status: string }>('GetRoutineCodeVersionInfo', {
				method: 'GET',
				query: version,
			});
			ready = Status.toLowerCase() === 'available';
			if (!ready && Status.toLowerCase() !== 'init')
				throw new Error(`平台处理产物时失败，状态是 ${Status}`);
		}
		await call('CreateRoutineCodeDeployment', {
			method: 'POST',
			query: {
				...named,
				Env: 'production',
				Strategy: 'percentage',
				CodeVersions: JSON.stringify([{ Percentage: 100, CodeVersion: created.CodeVersion }]),
			},
		});
	} catch (error) {
		// 没发成的版本也占个数，留着只会更早攒满。删不掉就算了，下次发布时会一起清。
		await remove(created.CodeVersion).catch(() => {});
		throw error;
	}
	return created.CodeVersion;
}
