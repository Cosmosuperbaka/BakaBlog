import { describe, expect, it } from 'vitest';
import { actionTone, subjectLink } from './activity.ts';
import { bytes, stamp, when } from './time.ts';

describe('when', () => {
	const now = new Date(2026, 11, 13, 15, 30);
	const at = (...parts: [number, number, number, number, number]) =>
		new Date(...parts).toISOString();

	it('一小时内说几分钟前', () => {
		expect(when(at(2026, 11, 13, 15, 30), now)).toBe('刚刚');
		expect(when(at(2026, 11, 13, 15, 3), now)).toBe('27 分钟前');
	});
	it('今天、昨天说钟点', () => {
		expect(when(at(2026, 11, 13, 9, 5), now)).toBe('今天 9:05');
		expect(when(at(2026, 11, 12, 23, 59), now)).toBe('昨天 23:59');
	});
	it('今年内说月日，更早带年份', () => {
		expect(when(at(2026, 2, 1, 8, 0), now)).toBe('3月1日');
		expect(when(at(2025, 11, 31, 8, 0), now)).toBe('2025年12月31日');
	});
});

describe('stamp', () => {
	it('今年的写到分钟，往年的只写日期，位数固定', () => {
		const now = new Date(2026, 2, 21, 12, 0);
		expect(stamp(new Date(2026, 0, 5, 8, 3).toISOString(), now)).toBe('01-05 08:03');
		expect(stamp(new Date(2025, 11, 18, 21, 40).toISOString(), now)).toBe('2025-12-18');
	});
});

describe('bytes', () => {
	it('按 1024 进位，小于 10 留一位小数', () => {
		expect(bytes(512)).toBe('512 B');
		expect(bytes(73097)).toBe('71 KB');
		expect(bytes(5 * 1024 * 1024 + 300 * 1024)).toBe('5.3 MB');
	});
});

describe('subjectLink', () => {
	it('还打得开的文章给编辑页，移走了的和别的对象不给', () => {
		expect(subjectLink({ action: 'post.update', subjectId: 'a' })).toBe('/posts/a');
		expect(subjectLink({ action: 'post.revision_restore', subjectId: 'a' })).toBe('/posts/a');
		expect(subjectLink({ action: 'post.trash', subjectId: 'a' })).toBeNull();
		expect(subjectLink({ action: 'post.purge', subjectId: 'a' })).toBeNull();
		expect(subjectLink({ action: 'friend.update', subjectId: 'a' })).toBeNull();
		expect(subjectLink({ action: 'post.update', subjectId: null })).toBeNull();
	});
});

describe('actionTone', () => {
	it('删除与失败是朱红，发布是松绿，撤回不算发布', () => {
		expect(actionTone('post.purge')).toBe('danger');
		expect(actionTone('auth.login_failed')).toBe('danger');
		expect(actionTone('post.publish')).toBe('ok');
		expect(actionTone('post.unpublish')).toBe('neutral');
	});
});
