import { z } from 'zod';

const key = 'bakablog:admin:trail';
const trailSchema = z.strictObject({
	/** 每条历史记录离开时滚到了哪里，键是它的序号。 */
	tops: z.record(z.string(), z.number()),
	/** 最近看的文章列表：筛选与页码都在地址里，从编辑页回去时照旧。 */
	list: z.strictObject({ path: z.string(), top: z.number() }),
});
export type Trail = z.infer<typeof trailSchema>;

/** 走过的路存在这个标签页里，刷新也不丢。 */
export function readTrail(storage: Storage, home: string): Trail {
	const saved = trailSchema.safeParse(JSON.parse(storage.getItem(key) ?? 'null'));
	return saved.success ? saved.data : { tops: {}, list: { path: home, top: 0 } };
}
export function writeTrail(storage: Storage, trail: Trail) {
	storage.setItem(key, JSON.stringify(trail));
}
