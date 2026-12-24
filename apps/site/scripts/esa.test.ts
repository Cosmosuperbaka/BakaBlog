import { strFromU8, strToU8, unzipSync } from 'fflate';
import { expect, it, vi } from 'vitest';
import { publish, sign } from './esa.ts';

const key = { id: 'test-id', secret: 'test-secret' };
const files = { 'index.html': strToU8('首页'), 'posts/a/index.html': strToU8('甲') };

/** 一个假的平台：记下收到的每个动作，answers 里给了的就按它回。 */
function setup(answers: Record<string, () => Response | undefined> = {}) {
	const calls: { action: string; params: Record<string, string> }[] = [];
	let uploaded: Record<string, string> = {};
	const defaults: Record<string, unknown> = {
		GetRoutine: {
			Envs: [
				{ CodeDeploy: { CodeVersions: [{ CodeVersion: '5' }] } },
				{ CodeDeploy: { CodeVersions: [{ CodeVersion: '1' }] } },
			],
		},
		ListRoutineCodeVersions: {
			CodeVersions: [1, 6, 3, 2, 5, 4].map((n) => ({
				CodeVersion: String(n),
				CreateTime: `2026-12-0${n}T00:00:00Z`,
			})),
		},
		CreateRoutineWithAssetsCodeVersion: {
			CodeVersion: '7',
			OssPostConfig: {
				OSSAccessKeyId: 'oss-id',
				Signature: 'signature',
				Url: 'https://oss.example.com/',
				Key: 'object',
				Policy: 'policy',
				XOssSecurityToken: 'token',
			},
		},
		GetRoutineCodeVersionInfo: { Status: 'available' },
	};
	const request = vi.fn<typeof fetch>(async (input, init) => {
		const url = new URL(String(input));
		const headers = new Headers(init?.headers);
		const action = headers.get('x-acs-action') ?? 'upload';
		if (init?.body instanceof FormData) {
			const { file, ...fields } = Object.fromEntries(init.body);
			calls.push({ action, params: fields as Record<string, string> });
			const zip = unzipSync(new Uint8Array(await (file as Blob).arrayBuffer()));
			uploaded = Object.fromEntries(Object.entries(zip).map(([p, data]) => [p, strFromU8(data)]));
		} else {
			const form = new URLSearchParams(String(init?.body ?? ''));
			calls.push({ action, params: Object.fromEntries([...url.searchParams, ...form]) });
		}
		return answers[action]?.() ?? Response.json(defaults[action] ?? {});
	});
	const pauses: number[] = [];
	const run = () =>
		publish('blog', files, {
			key,
			note: 'abc1234',
			fetch: request,
			wait: async (seconds) => void pauses.push(seconds),
			log: () => {},
		});
	const actions = () => calls.map(({ action }) => action);
	const removed = () =>
		calls.filter((c) => c.action === 'DeleteRoutineCodeVersion').map((c) => c.params.CodeVersion);
	return { calls, run, pauses, actions, removed, uploaded: () => uploaded };
}

const refusal = (status: number, Code: string) => Response.json({ Code, Message: '' }, { status });

it('签名与官方 SDK 对同样的输入算出来的一致', () => {
	const fixed = { now: new Date('2026-12-25T00:00:00.123Z'), nonce: 'fixed-nonce' };
	const plain = sign('GetRoutine', { method: 'GET', query: { Name: 'bakablog' } }, key, fixed);
	expect(plain.url).toBe('https://esa.cn-hangzhou.aliyuncs.com/?Name=bakablog');
	expect(plain.headers.authorization).toBe(
		'ACS3-HMAC-SHA256 Credential=test-id,SignedHeaders=host;x-acs-action;x-acs-content-sha256;x-acs-date;x-acs-signature-nonce;x-acs-version,Signature=f53110fb34dff81354a0ea5df807b470597c22909a1da8b168c81a18d2fb467f',
	);
	const form = {
		Name: 'bakablog',
		CodeDescription: "第 1 次 (it's *!*) a+b~c",
		ConfOptions: '{"NotFoundStrategy":"404Page"}',
	};
	const posted = sign('CreateRoutineWithAssetsCodeVersion', { method: 'POST', form }, key, fixed);
	expect(Object.fromEntries(new URLSearchParams(posted.body))).toEqual(form);
	expect(posted.headers.authorization).toContain(
		'Signature=df528c3fead273024441c1cc7bd33d0aa253d31f09b6d7a57ece009ffcd2ba00',
	);
});

it('先清掉用不着的旧版本，再上传，等处理完才切过去', async () => {
	let checks = 0;
	const f = setup({
		GetRoutineCodeVersionInfo: () => (++checks < 3 ? Response.json({ Status: 'init' }) : undefined),
	});
	expect(await f.run()).toBe('7');
	expect(f.actions()).toEqual([
		'GetRoutine',
		'ListRoutineCodeVersions',
		'DeleteRoutineCodeVersion',
		'CreateRoutineWithAssetsCodeVersion',
		'upload',
		...Array(3).fill('GetRoutineCodeVersionInfo'),
		'CreateRoutineCodeDeployment',
	]);
	// 1 和 5 正在用，没在用的留最近三个：6、4、3。
	expect(f.removed()).toEqual(['2']);
	expect(f.uploaded()).toEqual({ 'assets/index.html': '首页', 'assets/posts/a/index.html': '甲' });
	expect(f.calls.at(3)?.params).toMatchObject({
		CodeDescription: 'abc1234',
		ConfOptions: '{"NotFoundStrategy":"404Page"}',
	});
	expect(f.calls.at(4)?.params).toMatchObject({ key: 'object', policy: 'policy' });
	expect(f.calls.at(-1)?.params).toEqual({
		Name: 'blog',
		Env: 'production',
		Strategy: 'percentage',
		CodeVersions: '[{"Percentage":100,"CodeVersion":"7"}]',
	});
});

it('平台上还没有这个项目时先新建', async () => {
	const f = setup({
		GetRoutine: () => refusal(400, 'RoutineNotExist'),
		ListRoutineCodeVersions: () => Response.json({}),
	});
	await f.run();
	expect(f.actions().slice(0, 3)).toEqual([
		'GetRoutine',
		'CreateRoutine',
		'ListRoutineCodeVersions',
	]);
	expect(f.calls[1]?.params).toEqual({ Name: 'blog', HasAssets: 'true' });
});

it('没发成时线上不变，刚传的版本也删掉', async () => {
	const failed = setup({ GetRoutineCodeVersionInfo: () => Response.json({ Status: 'failed' }) });
	await expect(failed.run()).rejects.toThrow('状态是 failed');
	expect(failed.actions()).not.toContain('CreateRoutineCodeDeployment');
	expect(failed.removed().at(-1)).toBe('7');

	const stuck = setup({ GetRoutineCodeVersionInfo: () => Response.json({ Status: 'init' }) });
	await expect(stuck.run()).rejects.toThrow('一直没有处理完');
	expect(stuck.removed().at(-1)).toBe('7');

	const upload = setup({ upload: () => new Response(null, { status: 403 }) });
	await expect(upload.run()).rejects.toThrow('上传产物没有成功（403）');
	expect(upload.removed().at(-1)).toBe('7');
});

it('没连上、被限流或上一次还没收尾时隔一会儿再试，密钥不对这种直接报出来', async () => {
	const hiccups = [
		() => refusal(429, 'Throttling.User'),
		() => {
			throw new TypeError('没连上');
		},
	];
	const flaky = setup({ GetRoutine: () => hiccups.shift()?.() });
	expect(await flaky.run()).toBe('7');
	expect(flaky.pauses.slice(0, 2)).toEqual([2, 10]);

	const locked = [() => refusal(400, 'UserOperationStatusIsLocked')];
	const busy = setup({ CreateRoutineCodeDeployment: () => locked.shift()?.() });
	expect(await busy.run()).toBe('7');

	const wrong = setup({ GetRoutine: () => refusal(404, 'InvalidAccessKeyId.NotFound') });
	const error = await wrong.run().catch((reason: Error) => reason.message);
	expect(error).toContain('InvalidAccessKeyId.NotFound');
	expect(error).not.toContain(key.secret);
	expect(wrong.actions()).toEqual(['GetRoutine']);
});
