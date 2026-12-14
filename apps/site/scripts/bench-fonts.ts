import { getData } from '../src/data/index.ts';
import { combined, emitFonts, pageTexts, sharedText, subsetPlan } from './font-plan.ts';

const data = getData();
const pages = pageTexts(data);
const shared = sharedText(data, pages);
const all = await emitFonts(null, subsetPlan(combined(pages)));
for (const post of data.posts) {
	const usage = pages.get(post.url);
	if (!usage) continue;
	const single = await emitFonts(null, subsetPlan(usage));
	const split = await emitFonts(null, subsetPlan(usage, shared));
	function bytes({ files }: typeof all) {
		return files
			.filter(({ id }) => (id !== 'kai' || usage?.kai) && (id !== 'mono' || usage?.mono))
			.reduce((total, file) => total + file.bytes, 0);
	}
	console.log(post.slug, {
		全站: bytes(all),
		逐页: bytes(single),
		共享加增量: bytes(split),
		分片: Object.fromEntries(
			split.files.map(({ id, weight, bytes }) => [`${id}-${weight}`, bytes]),
		),
	});
}
