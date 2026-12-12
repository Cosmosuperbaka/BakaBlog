import { isIP } from 'node:net';
import { getConnInfo } from '@hono/node-server/conninfo';
import type { Context } from 'hono';
import { invalid } from './errors.ts';

function normalize(address: string | undefined) {
	if (address && isIP(address) === 4) return address;
	if (address && isIP(address) === 6 && !address.includes('%')) {
		const ipv6 = new URL(`http://[${address}]`).hostname.slice(1, -1);
		const mapped = /^::ffff:([a-f0-9]+):([a-f0-9]+)$/.exec(ipv6);
		if (!mapped) return ipv6;
		const octets = Buffer.from(
			mapped
				.slice(1)
				.map((part) => part.padStart(4, '0'))
				.join(''),
			'hex',
		);
		return [...octets].join('.');
	}
	return invalid('$', '无法确定来源地址');
}

export function clientAddress(c: Context, trustedHops: number) {
	const peer = normalize(getConnInfo(c).remote.address);
	if (trustedHops === 0) return peer;
	const chain = c.req.header('X-Forwarded-For')?.split(',');
	return normalize(chain?.at(-trustedHops)?.trim());
}
