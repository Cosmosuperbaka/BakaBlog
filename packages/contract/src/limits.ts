/** 界面也要用到的上限：输入框按它限长，「添加」按它停用，说明文字里也写它。 */
export const limits = {
	title: 120,
	summary: 300,
	/** 一篇文章的标签数。 */
	tags: 12,
	siteDescription: 200,
	friendDescription: 120,
	/** 站点设置里的分类数。 */
	categories: 20,
	/** 作者资料里的链接条数。 */
	authorLinks: 8,
	/** 一篇文章记住的旧地址数，超出时丢掉最早的。 */
	previousSlugs: 20,
	/** 一篇文章保留的历史版本数，超出时丢掉最早的；最近一次发布时的那一版不受此限，始终保留。 */
	revisions: 200,
	/** 文章在回收站里留多少天，到期连同历史版本一起清除。 */
	trashDays: 30,
	/** 写作约定的字数。 */
	conventions: 20_000,
	/** 列表的搜索词。能整条贴进一篇文章的网址。 */
	search: 300,
} as const;
