import { randomBytes, type ScryptOptions, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';

const derive = promisify<string, string, number, ScryptOptions, Buffer>(scrypt);

/** 算一次约占 32 MB、两百毫秒：站主登录察觉不到，拿到哈希的人却没法成批地试。 */
const strong = { N: 2 ** 15, r: 8, p: 3 };
type Cost = typeof strong;
const options = (cost: Cost) => ({ ...cost, maxmem: 256 * cost.N * cost.r });

// 用冒号隔开：美元符号会被 shell 和 Compose 当成变量，抄进环境配置就少一截。
const pattern = /^scrypt:(\d+):(\d+):(\d+):([0-9a-f]{32}):([0-9a-f]{128})$/;

/** 代价写在哈希里，以后调高时，已有的哈希照样能验证。 */
export async function hashPassword(password: string, cost: Cost = strong) {
	const salt = randomBytes(16).toString('hex');
	const key = await derive(password, salt, 64, options(cost));
	return ['scrypt', cost.N, cost.r, cost.p, salt, key.toString('hex')].join(':');
}

export function readHash(hash: string) {
	const [, N, r, p, salt, key] = pattern.exec(hash) ?? [];
	if (!salt || !key)
		throw new Error(
			'CMS_PASSWORD_HASH 不是管理员密码的哈希，请用 src/cli/hash-password.ts 重新生成',
		);
	return { cost: { N: Number(N), r: Number(r), p: Number(p) }, salt, key: Buffer.from(key, 'hex') };
}

export async function verifyPassword(password: string, hash: string) {
	const { cost, salt, key } = readHash(hash);
	return timingSafeEqual(key, await derive(password, salt, key.length, options(cost)));
}
