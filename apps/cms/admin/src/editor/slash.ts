/**
 * 斜杠菜单的条目与筛选。条目只收 `@bakablog/markdown` 的写法说明里列出的写法。
 *
 * 模板里用 ⟨…⟩ 标出插入后要选中的文字（没有时光标落在模板末尾）；
 * `block` 表示这一段要独占几行，插入时前后会补足空行。
 */

export type SlashGroup = '基本' | '提示框' | '插入' | '行内';

export interface SlashItem {
	id: string;
	label: string;
	hint: string;
	group: SlashGroup;
	/** 英文别名与拼音（全拼、首字母），筛选时一起匹配。 */
	keys: readonly string[];
	template: string;
	block?: boolean;
	/** 不是插入文字，而是交给编辑器外层处理的动作。 */
	action?: 'upload' | 'pick-media';
}

/** 菜单与条目在页面上的 id，可编辑元素凭它们告诉读屏现在选中的是哪一项。 */
export const slashMenuId = 'slash-menu';
export const slashOptionId = (item: SlashItem) => `slash-${item.id}`;

const callout = (
	kind: string,
	label: string,
	hint: string,
	keys: readonly string[],
): SlashItem => ({
	id: `callout-${kind.toLowerCase()}`,
	label: `提示框：${label}`,
	hint,
	group: '提示框',
	keys: [kind.toLowerCase(), 'callout', 'tsk', 'tishikuai', ...keys],
	template: `> [!${kind}]\n> ⟨内容⟩`,
	block: true,
});

export const slashItems: readonly SlashItem[] = [
	{
		id: 'h2',
		label: '二级标题',
		hint: '##',
		group: '基本',
		keys: ['h2', 'heading', 'title', 'bt', 'biaoti', 'ejbt'],
		template: '## ⟨标题⟩',
	},
	{
		id: 'h3',
		label: '三级标题',
		hint: '###',
		group: '基本',
		keys: ['h3', 'heading', 'bt', 'biaoti', 'sjbt'],
		template: '### ⟨标题⟩',
	},
	{
		id: 'h4',
		label: '四级标题',
		hint: '####',
		group: '基本',
		keys: ['h4', 'heading', 'bt', 'biaoti', 'sijbt'],
		template: '#### ⟨标题⟩',
	},
	{
		id: 'quote',
		label: '引用',
		hint: '>',
		group: '基本',
		keys: ['quote', 'blockquote', 'yy', 'yinyong'],
		template: '> ⟨引文⟩',
	},
	{
		id: 'quote-credit',
		label: '带出处的引用',
		hint: '最后一行写出处',
		group: '基本',
		keys: ['quote', 'credit', 'cite', 'yy', 'yinyong', 'cc', 'chuchu'],
		template: '> ⟨引文⟩\n> —— 出处',
		block: true,
	},
	{
		id: 'ul',
		label: '无序列表',
		hint: '-',
		group: '基本',
		keys: ['ul', 'list', 'bullet', 'lb', 'liebiao', 'wxlb'],
		template: '- ⟨⟩',
	},
	{
		id: 'ol',
		label: '有序列表',
		hint: '1.',
		group: '基本',
		keys: ['ol', 'list', 'number', 'lb', 'liebiao', 'yxlb'],
		template: '1. ⟨⟩',
	},
	{
		id: 'task',
		label: '任务列表',
		hint: '[ ]',
		group: '基本',
		keys: ['task', 'todo', 'checkbox', 'rw', 'renwu', 'rwlb', 'db', 'daiban'],
		template: '- [ ] ⟨⟩',
	},
	{
		id: 'code',
		label: '代码块',
		hint: '```',
		group: '基本',
		keys: ['code', 'pre', 'fence', 'dm', 'daima', 'dmk'],
		template: '```⟨ts⟩\n\n```',
		block: true,
	},
	{
		id: 'table',
		label: '表格',
		hint: '| |',
		group: '基本',
		keys: ['table', 'grid', 'bg', 'biaoge'],
		template: '| ⟨表头⟩ | 表头 |\n| --- | --- |\n|  |  |',
		block: true,
	},
	{
		id: 'hr',
		label: '分割线',
		hint: '---',
		group: '基本',
		keys: ['hr', 'divider', 'rule', 'line', 'fgx', 'fengexian'],
		template: '---\n',
		block: true,
	},
	callout('NOTE', '说明', '补充说明', ['sm', 'shuoming', '备注']),
	callout('TIP', '技巧', '一个小窍门', ['jq', 'jiqiao']),
	callout('IMPORTANT', '要点', '别漏看的地方', ['yd', 'yaodian']),
	callout('WARNING', '注意', '可能出问题的地方', ['zy', 'zhuyi', '警告', 'jg', 'jinggao']),
	callout('CAUTION', '危险', '会造成损失的操作', ['wx', 'weixian']),
	{
		id: 'image',
		label: '图片',
		hint: '写好路径与替代文字',
		group: '插入',
		keys: ['image', 'img', 'picture', 'photo', 'tp', 'tupian'],
		template: '![⟨替代文字⟩](/media/ "图注")',
	},
	{
		id: 'upload',
		label: '上传图片',
		hint: '也可拖入或粘贴',
		group: '插入',
		keys: ['upload', 'image', 'sc', 'shangchuan', 'sctp', 'tupian'],
		template: '',
		action: 'upload',
	},
	{
		id: 'pick-media',
		label: '从媒体库选图',
		hint: '已经传过的图片',
		group: '插入',
		keys: ['media', 'library', 'image', 'mtk', 'meitiku', 'tp', 'tupian'],
		template: '',
		action: 'pick-media',
	},
	{
		id: 'math',
		label: '公式',
		hint: '独占一行的公式',
		group: '插入',
		keys: ['math', 'latex', 'katex', 'formula', 'equation', 'gs', 'gongshi'],
		template: '$$\n⟨E = mc^2⟩\n$$',
		block: true,
	},
	{
		id: 'footnote',
		label: '脚注',
		hint: '注释写在这里',
		group: '插入',
		keys: ['footnote', 'fn', 'jz', 'jiaozhu', '注释', 'zs'],
		template: '[^n]: ⟨注释内容⟩',
	},
	{
		id: 'details',
		label: '折叠',
		hint: '点开才看得到',
		group: '插入',
		keys: ['details', 'fold', 'collapse', 'spoiler', 'zd', 'zhedie'],
		template: ':::details[⟨点开看答案⟩]\n折叠起来的内容。\n:::',
		block: true,
	},
	{
		id: 'poem',
		label: '诗与歌词',
		hint: '换行原样保留',
		group: '插入',
		keys: ['poem', 'lyrics', 'verse', 's', 'shi', 'gc', 'geci', 'ssygc'],
		template: ':::poem\n⟨每行一句，⟩\n:::',
		block: true,
	},
	{
		id: 'postcard',
		label: '文章卡片',
		hint: '一段只写一个站内链接',
		group: '插入',
		keys: ['card', 'post', 'link', 'wzkp', 'wenzhang', 'kp', 'kapian'],
		template: '[⟨文章标题⟩](/posts/slug/)',
		block: true,
	},
	{
		id: 'bilibili',
		label: '视频：哔哩哔哩',
		hint: '填 BV 号',
		group: '插入',
		keys: ['video', 'bilibili', 'bili', 'sp', 'shipin', 'blbl'],
		template: '::bilibili{id=⟨BV1xx411c7mD⟩}',
		block: true,
	},
	{
		id: 'youtube',
		label: '视频：YouTube',
		hint: '填视频编号',
		group: '插入',
		keys: ['video', 'youtube', 'yt', 'sp', 'shipin'],
		template: '::youtube{id=⟨dQw4w9WgXcQ⟩}',
		block: true,
	},
	{
		id: 'spoiler',
		label: '剧透',
		hint: '点击后才显示',
		group: '行内',
		keys: ['spoiler', 'hide', 'jt', 'jutou'],
		template: '||⟨被遮住的文字⟩||',
	},
	{
		id: 'mark',
		label: '高亮',
		hint: '划出重点',
		group: '行内',
		keys: ['highlight', 'mark', 'gl', 'gaoliang', 'zd', 'zhongdian'],
		template: '==⟨重点⟩==',
	},
	{
		id: 'ruby',
		label: '注音',
		hint: '字上标读音',
		group: '行内',
		keys: ['ruby', 'furigana', 'pinyin', 'zy', 'zhuyin'],
		template: '{⟨漢字⟩|かんじ}',
	},
	{
		id: 'kbd',
		label: '按键',
		hint: '键盘上的键',
		group: '行内',
		keys: ['kbd', 'key', 'keyboard', 'aj', 'anjian'],
		template: '<kbd>⟨Ctrl⟩</kbd>',
	},
];

/** 筛选打分：名字的开头 > 别名或拼音的开头 > 名字里含有 > 别名里含有 > 首字母按顺序出现。 */
function score(item: SlashItem, query: string): number {
	if (item.label.startsWith(query)) return 6;
	if (item.keys.some((k) => k === query)) return 5;
	if (item.keys.some((k) => k.startsWith(query))) return 4;
	if (item.label.includes(query)) return 3;
	if (item.keys.some((k) => k.includes(query))) return 2;
	if (/^[a-z]+$/.test(query) && item.keys.some((k) => subsequence(query, k))) return 1;
	return 0;
}

function subsequence(needle: string, hay: string) {
	let i = 0;
	for (const ch of hay) if (ch === needle[i]) i++;
	return i === needle.length;
}

/** 按输入筛选条目；没有输入时原样返回。分数相同的保持原来的顺序。 */
export function filterSlash(items: readonly SlashItem[], raw: string): SlashItem[] {
	const query = raw.trim().toLowerCase();
	if (!query) return [...items];
	return items
		.map((item, index) => ({ item, index, score: score(item, query) }))
		.filter((x) => x.score > 0)
		.sort((a, b) => b.score - a.score || a.index - b.index)
		.map((x) => x.item);
}

/** 把模板拆成要插入的文字与要选中的范围（相对模板开头）。 */
export function expandTemplate(template: string): { text: string; from: number; to: number } {
	const open = template.indexOf('⟨');
	const close = template.indexOf('⟩', open);
	if (open < 0 || close < 0) return { text: template, from: template.length, to: template.length };
	const text =
		template.slice(0, open) + template.slice(open + 1, close) + template.slice(close + 1);
	return { text, from: open, to: close - 1 };
}
