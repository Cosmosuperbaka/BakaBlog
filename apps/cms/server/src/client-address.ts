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

/** 有的代理把端口也写进转发头：198.51.100.7:4431、[2001:db8::1]:4431。 */
const withoutPort = (value: string) =>
	/^\[(.+)\](?::\d+)?$/.exec(value)?.[1] ?? /^([\d.]+):\d+$/.exec(value)?.[1] ?? value;

export function clientAddress(c: Context, trustedHops: number) {
	const peer = normalize(getConnInfo(c).remote.address);
	if (trustedHops === 0) return peer;
	const chain = c.req.header('X-Forwarded-For')?.split(',');
	return normalize(withoutPort(chain?.at(-trustedHops)?.trim() ?? ''));
}

/**
 * 限次数时算作同一个来源的范围。IPv6 一户至少分到一个 /64，在里面换地址不算新来源；
 * 有的一户分到 /56，一个人还能要到一整个 /48，再给出这两段供合计用。IPv4 没有这回事。
 */
export function sourceRange(address: string) {
	if (isIP(address) !== 6) return { household: address, block: null, network: null };
	const [left = [], right] = address.split('::').map((half) => half.split(':').filter(Boolean));
	const zeros = right ? Array<string>(8 - left.length - right.length).fill('0') : [];
	const groups = [...left, ...zeros, ...(right ?? [])];
	const prefix = groups.slice(0, 3).join(':');
	const subnet = Number.parseInt(groups[3] ?? '', 16);
	return {
		household: `${prefix}:${subnet.toString(16)}::/64`,
		block: `${prefix}:${(subnet & 0xff00).toString(16)}::/56`,
		network: `${prefix}::/48`,
	};
}

/** 只用来分辨来源、不必拒绝谁的地方用：代理层数填错时取不到来源，退回直连的那一方。 */
export function sourceOf(c: Context, trustedHops: number) {
	try {
		return sourceRange(clientAddress(c, trustedHops));
	} catch {
		return { household: getConnInfo(c).remote.address ?? '', block: null, network: null };
	}
}
