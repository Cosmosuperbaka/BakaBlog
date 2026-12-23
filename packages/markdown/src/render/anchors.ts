import GithubSlugger, { slug } from 'github-slugger';

/** 按出现顺序给标题分配锚点，同名的往后编号。`ui-`、`fn-` 开头的留给页面自己用。 */
export function anchors() {
	const slugger = new GithubSlugger();
	return (label: string) => {
		const id = slugger.slug(slug(label) || 'section');
		return /^(?:ui|fn|fnref)-/.test(id) ? slugger.slug(`section-${id}`) : id;
	};
}
