/** 把几篇文章的标题说出来，太多时只举前三篇。 */
export const titles = (names: readonly string[]) =>
	names
		.slice(0, 3)
		.map((name) => `《${name}》`)
		.join('、') + (names.length > 3 ? `等 ${names.length} 篇` : '');
