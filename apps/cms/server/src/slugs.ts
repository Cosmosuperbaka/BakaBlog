/** 从标题里取英文与数字作地址，取不到就用 post，与已有的重复时往后编号。 */
export function generatedSlug(title: string, occupied: ReadonlySet<string>) {
	const base =
		title
			.toLowerCase()
			.replace(/[^a-z0-9]+/g, '-')
			.slice(0, 80)
			.replace(/^-|-$/g, '') || 'post';
	let slug = base;
	for (let suffix = 2; occupied.has(slug); suffix++) slug = `${base}-${suffix}`;
	return slug;
}
