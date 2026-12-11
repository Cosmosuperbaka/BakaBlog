export function generatedSlug(
	title: string,
	fallback: string,
	occupied: (slug: string) => boolean,
) {
	const base =
		title
			.toLowerCase()
			.replace(/[^a-z0-9]+/g, '-')
			.slice(0, 80)
			.replace(/^-|-$/g, '') || fallback;
	let slug = base;
	for (let suffix = 2; occupied(slug); suffix++) slug = `${base}-${suffix}`;
	return slug;
}
