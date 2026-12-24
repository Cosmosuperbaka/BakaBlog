import { describe, expect, it } from 'vitest';
import {
	maxVisitSeconds,
	visitProgressSchema,
	visitReportQuerySchema,
	visitStartSchema,
} from './visits.ts';

const start = {
	id: '3f0c1d0e-6a53-4a0e-9d4c-2b8f1f6d7c11',
	page: { kind: 'home' },
	referrer: '',
	device: 'phone',
};
const accepts = (change: object) => visitStartSchema.safeParse({ ...start, ...change }).success;

describe('上报访问', () => {
	it('每种页面只带自己的参数', () => {
		expect(accepts({})).toBe(true);
		expect(accepts({ page: { kind: 'post', slug: 'hello' } })).toBe(true);
		expect(accepts({ page: { kind: 'missing', path: '/没有的页/' } })).toBe(true);
		expect(accepts({ page: { kind: 'post' } })).toBe(false);
		expect(accepts({ page: { kind: 'home', slug: 'hello' } })).toBe(false);
		expect(accepts({ page: { kind: 'missing', path: '没有斜杠' } })).toBe(false);
		expect(accepts({ page: { kind: 'admin' } })).toBe(false);
	});

	it('编号、长度与字段都要合规', () => {
		expect(accepts({ id: '1' })).toBe(false);
		expect(accepts({ device: 'watch' })).toBe(false);
		expect(accepts({ referrer: 'a'.repeat(500) })).toBe(true);
		expect(accepts({ referrer: 'a'.repeat(501) })).toBe(false);
		expect(accepts({ page: { kind: 'missing', path: `/${'a'.repeat(299)}` } })).toBe(true);
		expect(accepts({ page: { kind: 'missing', path: `/${'a'.repeat(300)}` } })).toBe(false);
		expect(accepts({ screen: '390x844' })).toBe(false);
	});

	it('进度是整数，停留最多三小时，正文最多读完', () => {
		const check = (seconds: number, depth: number) =>
			visitProgressSchema.safeParse({ seconds, depth }).success;
		expect(check(0, 0)).toBe(true);
		expect(check(maxVisitSeconds, 100)).toBe(true);
		expect(check(maxVisitSeconds + 1, 100)).toBe(false);
		expect(check(1, 101)).toBe(false);
		expect(check(1.5, 1)).toBe(false);
	});
});

it('报表不写范围就是近 7 天', () => {
	expect(visitReportQuerySchema.parse({})).toEqual({ range: 'week' });
	expect(visitReportQuerySchema.safeParse({ range: 'week', page: '1' }).success).toBe(false);
});
