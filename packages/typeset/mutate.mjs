import { spawnSync } from 'node:child_process';
import {
	copyFileSync,
	mkdirSync,
	mkdtempSync,
	readdirSync,
	readFileSync,
	rmSync,
	writeFileSync,
} from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

// 每项只改临时副本的一处；必须是原有测试的断言失败，收集、导入或编译错误不算检出。
const root = fileURLToPath(new URL('.', import.meta.url));
const src = join(root, 'src'),
	mutants = [];
const punctuation = readFileSync(join(src, 'punctuation.ts'), 'utf8');
for (const match of punctuation.matchAll(/export const (\w+) = '([^']+)';/gu)) {
	const [declaration, table, chars] = match;
	for (const ch of chars.replaceAll('\\\\', '\\'))
		mutants.push([
			`${table} 删除 ${ch}`,
			'punctuation.ts',
			declaration,
			declaration.replace(chars, chars.replace(ch === '\\' ? '\\\\' : ch, '')),
		]);
}
function rule(label, from, to) {
	mutants.push([label, 'prepare.ts', from, to]);
}
rule('拆开附前原子', 'if (a.attached[i])', 'if (false)');
rule('不换行空格左侧可断', 'lk === K.nbsp || rk === K.nbsp', 'lk === K.nbsp');
rule('不换行空格右侧可断', 'lk === K.nbsp || rk === K.nbsp', 'rk === K.nbsp');
for (const ch of ['\\u2060', '\\ufeff'])
	rule(`忽略 ${ch}`, '[\\u2060\\ufeff]', `[${ch === '\\u2060' ? '\\ufeff' : '\\u2060'}]`);
rule('颠倒标点配对奇偶', 'streak % 2 === 1', 'streak % 2 === 0');
rule('拆开数字串', 'digit.test(right) || punct.NUMBER_SUFFIX', 'false || punct.NUMBER_SUFFIX');
rule('拆开货币与数字', 'currency.test(left)', 'false');
rule('拆开小数或千分组', 'punct.NUMBER_SEPARATOR.includes(left)', 'false');
rule('拆普通词不罚', "'分隔符' : '紧急拆词'", "'分隔符' : ''");
mutants.push(['普通词容得下时也应急', 'emergency.ts', 'j > i + 1 && !fits(i, j, w)', 'j > i + 1']);
mutants.push(['拆开附着的开始边', 'prepare.ts', 'edgeAt < 0 ? at : edgeAt', 'at']);
mutants.push(
	['丢弃结束边宽', 'prepare.ts', '(empty?.width ?? 0) + item.width', '(empty?.width ?? 0)'],
	['丢弃空盒的开始边', 'prepare.ts', 'openEdges.length >= assigned', 'false', '嵌套空盒'],
	['重复结算已有内容的开始边', 'prepare.ts', 'openEdges.length >= assigned', 'true', '嵌套空盒'],
	[
		'空盒带走祖先开始边',
		'prepare.ts',
		'const frame = openEdges.pop();',
		'if (a.after.length && openEdges.length > assigned) { assignStarts(); append(edge, barrier); reset(); } const frame = openEdges.pop();',
		'嵌套透明空盒',
	],
	[
		'原有换行漏传屏障',
		'prepare.ts',
		'append(edge, barrier)',
		'append(edge, false)',
		'嵌套透明空盒',
	],
	[
		'行首开括号忽略屏障',
		'line.ts',
		'q.trimOpening && !a.leftBarrier[s]',
		'q.trimOpening',
		'嵌套透明空盒',
	],
	[
		'透明边干扰孤引号',
		'prepare.ts',
		'transparent.push(transparent.at(-1)! + Number',
		'transparent.push(0 * Number',
		'任意位置插入',
		'optimality.test.ts',
	],
	['完整表外词无下界', 'line.ts', 'run.unit * (run.end - i)', '0', '完整表外短词'],
	['禁止利用前文余量', 'emergency.ts', 'let i = t - 2', 'let i = -1', '紧急拆词允许'],
	['分隔符单独成行', 'emergency.ts', 'e + 1 === end', 'false', '紧急拆词允许'],
	[
		'不向窄行回退',
		'emergency.ts',
		'back = ahead',
		'back = 0',
		'小规模独立枚举',
		'optimality.test.ts',
	],
	[
		'仅避开一行变窄',
		'emergency.ts',
		'Math.min(3, last - next)',
		'Math.min(1, last - next)',
		'紧急拆词允许',
	],
	['直测不可达后缀', 'planner.ts', '&& !splits) continue', '&& false) continue', '变宽表外长词'],
	['取消回调次数预算', 'emergency.ts', '--calls < 0', 'false', '测量预算耗尽'],
	['取消累计长度预算', 'emergency.ts', 'units < 0', 'false', '测量预算耗尽'],
	[
		'强断忽略容差',
		'planner.ts',
		'preceding.slack + p.params.tolerance',
		'preceding.slack',
		'强断容差',
	],
	['缺少切分器静默放行', 'prepare.ts', '!hasSegmenter()', 'false', '缺少全局切分器'],
	[
		'快路径绕过外部注入',
		'grapheme.ts',
		'!segmenter && simple.test(text)',
		'simple.test(text)',
		'缺少全局切分器',
	],
	['写死代码罚分', 'line.ts', 'params.codeBreak', '12', '正文和代码分隔符'],
	['写死普通罚分', 'line.ts', 'params.separatorBreak', '6', '正文和代码分隔符'],
	[
		'恢复旧软断节点',
		'dom/write.ts',
		"const marker = element.ownerDocument.createElement('span')",
		"const marker = element.ownerDocument.createElement('wbr')",
		'同一位置合并',
		'dom/dom.test.ts',
	],
	[
		'软断失效仍接管',
		'dom/probe.ts',
		'layout.box(soft).height === 96',
		'true',
		'硬条件不成立',
		'dom/dom.test.ts',
	],
	[
		'强断失效仍接管',
		'dom/probe.ts',
		'layout.box(hard).height === 96',
		'true',
		'硬条件不成立',
		'dom/dom.test.ts',
	],
	['不漏断也加词距', 'dom/probe.ts', 'missed > 0', 'true', '软断点词距开关', 'dom/dom.test.ts'],
	[
		'字体未就绪就加载样字',
		'dom/probe.ts',
		'await document.fonts.ready;\n\t\tawait Promise.all(loads.map',
		'await Promise.all(loads.map',
		'等页面字体就绪',
		'dom/dom.test.ts',
	],
	[
		'忽略组合字形的实宽',
		'dom/probe.ts',
		'near(pair, 32)',
		'true',
		'单字 fwid 失败',
		'dom/dom.test.ts',
	],
	['关闭组合字形', 'dom/probe.ts', 'near(pair, 32)', 'false', '单字全宽失败时', 'dom/dom.test.ts'],
	[
		'漏写组合字形补宽',
		'dom/write.ts',
		"'--bt-advance'",
		"'--bt-wrong'",
		'单字全宽失败时',
		'dom/dom.test.ts',
	],
	[
		'补均排也使用无伸展代价',
		'dom/controller.ts',
		'capabilities.justify || capabilities.manual',
		'capabilities.justify',
		'补均排复用原生断法',
		'dom/dom.test.ts',
	],
	['补均排漏掉空格', 'planner.ts', 'if (space)', 'if (false)', '补均排沿用空格', 'dom/dom.test.ts'],
	[
		'成对标点内部也伸展',
		'planner.ts',
		'!gap || !shares[i]',
		'!gap || !(shares[i] ||= 1)',
		'补均排沿用空格',
		'dom/dom.test.ts',
	],
	[
		'首批仍等交叉通知',
		'dom/watch.ts',
		'if (initial.length) batch',
		'if (false) batch',
		'首批已有版面',
		'dom/dom.test.ts',
	],
	[
		'首批遗漏第一次换宽',
		'dom/watch.ts',
		'item.width ?? measuredWidth(element)',
		'item.width',
		'第一次尺寸通知',
		'dom/dom.test.ts',
	],
	[
		'长文忽略远近',
		'dom/watch.ts',
		'if (!short && !near)',
		'if (false)',
		'长文首批只处理附近',
		'dom/dom.test.ts',
	],
	[
		'试加词距溢出仍开启',
		'dom/probe.ts',
		'spaced.scrollWidth <= spaced.clientWidth',
		'true',
		'软断点词距开关',
		'dom/dom.test.ts',
	],
	[
		'试加词距仍漏断也开启',
		'dom/probe.ts',
		'layout.box(spaced).height === 96',
		'true',
		'软断点词距开关',
		'dom/dom.test.ts',
	],
	[
		'词距未超过余量',
		'dom/write.ts',
		'Math.ceil(slack) + 1',
		'Math.ceil(slack)',
		'同一位置合并',
		'dom/dom.test.ts',
	],
	[
		'浮动首字旁的词距超出余量',
		'dom/write.ts',
		'index < floatLines',
		'false',
		'软断点词距在首字',
		'dom/dom.test.ts',
	],
	[
		'错把跨行包围盒当作原子宽度',
		'dom/read.ts',
		'layout.atomWidth(node)',
		'layout.box(node).width',
		'跨行公式',
		'dom/dom.test.ts',
	],
	[
		'把上下标算作独立行',
		'dom/layout.ts',
		'for (const atom of atoms)',
		'for (const atom of [])',
		'跨行公式',
		'dom/dom.test.ts',
	],
	[
		'无伸展也判为均排',
		'dom/probe.ts',
		'near(first, expected)',
		'true',
		'只缺汉字均排',
		'dom/dom.test.ts',
	],
	['无伸展仍采用原价', 'dom/controller.ts', '512000', '512', '只缺汉字均排', 'dom/dom.test.ts'],
	[
		'无伸展仍分摊空余',
		'dom/controller.ts',
		'allowStretch: false',
		'allowStretch: true',
		'只缺汉字均排',
		'dom/dom.test.ts',
	],
	[
		'无字素支持仍启动',
		'dom/probe.ts',
		'if (!hasSegmenter())',
		'if (false)',
		'缺少原生字素',
		'dom/dom.test.ts',
	],
);
// 第五项直接指定负责检出这一变异的测试；第六项可选独立的性质测试文件。
mutants.push(
	[
		'原有换行丢失前行松紧',
		'planner.ts',
		'cost.set(tail.cost, (count - 1) * 3)',
		'cost.fill(tail.cost[0]!, (count - 1) * 3)',
		'原有换行参与',
	],
	['向长后缀探测', 'emergency.ts', 'high = first;', 'high = cuts.length - 1;', '表外长词测量总量'],
	[
		'少取一个可放字素',
		'emergency.ts',
		'Math.max(first, low - 1)',
		'Math.max(first, low - 2)',
		'表外长词测量总量',
	],
	[
		'过早生成词内候选',
		'planner.ts',
		'sections[0]!.tails[0]!.violation > 0',
		'true',
		'紧急断点只给',
	],
	[
		'比例宽标点仍收半',
		'line.ts',
		'Math.abs(a.width[i]! - size) <= params.tolerance',
		'true',
		'比例宽标点',
	],

	['快路径拆开连接符', 'grapheme.ts', '\\u2000-\\u200b', '\\u2000-\\u200d', '默认与注入字素路径'],
	['快路径拆开回车换行', 'grapheme.ts', '\\t\\n\\f', '\\t\\r\\n\\f', '默认与注入字素路径'],

	[
		'屏障清空引号栈',
		'prepare.ts',
		'if (a.kind[i] === K.atom) {',
		'if (a.leftBarrier[i] || a.kind[i] === K.atom) {',
		'引号配对跨屏障',
	],
	[
		'代码引号进入配对栈',
		'prepare.ts',
		'!style?.fullWidth || style.code ||',
		'!style?.fullWidth ||',
		'引号配对跨屏障',
	],
	['多标点漏计孤字', 'line.ts', 's > g.orphanAfter', 's > g.orphanAfter && e - s <= 2', '末行孤字'],
	['忽略断点空格', 'planner.ts', 'line.used + g.original[s]!', 'line.used', '只有接得下'],
	['放过非法行宽', 'planner.ts', '!Number.isFinite(w) || w < 0', 'w < 0', '非法行宽'],
	[
		'忽略后段的行宽阶段',
		'planner.ts',
		'const tail = suffix?.[phase]',
		'const tail = suffix?.[0]',
		'原有换行参与',
	],
	[
		'数字跨屏障黏合',
		'prepare.ts',
		'const continuous = joined(a, i);',
		'const continuous = true;',
		'数字串、后缀',
	],
	['协议斜线中间可断', 'prepare.ts', "rule = '协议分隔'", "rule = '分隔符'", '普通长网址'],
	['均衡偏差恢复旧权重', 'model.ts', 'balance: 0.5,', 'balance: 1,', '均衡标题'],
	['降低非标点罚分', 'model.ts', 'nonPunctuation: 1.5,', 'nonPunctuation: 0.5,', '均衡标题'],
	['降低词内罚分', 'model.ts', 'insideWord: 6,', 'insideWord: 2,', '均衡标题'],
	[
		'零档全宽差值记反',
		'line.ts',
		'style.size - (Number.isNaN(raw)',
		'style.size + (Number.isNaN(raw)',
		'随机富文本',
		'optimality.test.ts',
	],
);
for (const order of [
	[1, 0, 2, 3],
	[0, 2, 1, 3],
	[0, 1, 3, 2],
])
	mutants.push([
		`交换相邻档 ${order.join('')}`,
		'line.ts',
		'for (let t = 0; t < 4; t++) {\n\t\tlet take = 0;',
		`for (const t of [${order.join(',')}]) {\n\t\tlet take = 0;`,
	]);

// 指定应当变红的规则用例，其他断言即使失败也不能替它通过。
function expectedTest(name) {
	const [table, ch] = name.split(' 删除 ');
	if (ch) {
		if (table === 'FULL_WIDTH_BY_FEATURE') return '孤引号';
		if (table === 'MIDDLE_DOT' || '“”‘’'.includes(ch)) return '全宽引号与点';
		if (table === 'OPENING' || table === 'ASCII_NO_END') return `避尾 ${ch}`;
		if (table === 'UNBREAKABLE_PAIR') return `每两个 ${ch}`;
		if (table.startsWith('NUMBER_')) return '数字串、后缀';
		if (table === 'WORD_BREAK_AFTER') return '行内代码保持';
		return `避头 ${ch}`;
	}
	if (name.includes('原子')) return '附前原子';
	if (name.includes('空格') || name.startsWith('忽略')) return '不换行空格与两种';
	if (name.includes('奇偶')) return '每两个';
	if (/数字|货币|千分组/u.test(name)) return '数字串、后缀';
	if (name.includes('普通词')) return '整词原样';
	if (name.includes('边')) return '边框宽度';
	if (name.includes('相邻档')) return '四档依次用尽';
	return '字素跨文本节点';
}
const temp = mkdtempSync(join(root, '.typeset-mutants-'));
function removeCopies() {
	if (dirname(resolve(temp)) !== resolve(root) || !basename(temp).startsWith('.typeset-mutants-'))
		throw new Error('临时目录越界');
	rmSync(temp, { recursive: true, force: true });
}
try {
	mkdirSync(join(temp, 'fixtures'));
	copyFileSync(join(root, 'fixtures/long-words.ts'), join(temp, 'fixtures/long-words.ts'));
	const files = readdirSync(src).filter((f) => f.endsWith('.ts') && !f.endsWith('.test.ts'));
	for (const [i, [label, file, from, to, , testFile = 'rules.test.ts']] of mutants.entries()) {
		const dir = join(temp, String(i));
		mkdirSync(dir);
		const copies = [...files, testFile];
		if (testFile.startsWith('dom/')) {
			mkdirSync(join(dir, 'dom'));
			for (const name of readdirSync(join(src, 'dom')))
				if (name.endsWith('.ts') && !name.endsWith('.test.ts')) copies.push(`dom/${name}`);
		}
		for (const name of copies) {
			let code = readFileSync(join(src, name), 'utf8').replaceAll('\r\n', '\n');
			if (name === file) {
				if (code.split(from).length !== 2) throw new Error(`变异位点无法唯一定位：${label}`);
				code = code.replace(from, () => to);
			}
			writeFileSync(join(dir, name), code);
		}
	}
	const report = join(temp, 'results.json');
	const run = spawnSync(
		process.execPath,
		[
			join(root, 'node_modules/vitest/vitest.mjs'),
			'run',
			'--root',
			temp,
			'--maxWorkers',
			'4',
			'--reporter=json',
			`--outputFile=${report}`,
		],
		{ encoding: 'utf8', cwd: root },
	);
	if (run.error) throw run.error;
	const results = JSON.parse(readFileSync(report, 'utf8')).testResults;
	const failures = [];
	for (const [i, [name, , , , testName = expectedTest(name)]] of mutants.entries()) {
		const result = results.find(
			(r) => basename(dirname(r.name).replace(/[\\/]dom$/u, '')) === String(i),
		);
		if (
			!result?.assertionResults.some(
				(a) =>
					a.status === 'failed' &&
					a.title.includes(testName) &&
					a.failureMessages.some((m) => m.includes('AssertionError')),
			)
		)
			failures.push(name);
	}
	console.log(`逐项变异检出 ${mutants.length - failures.length}/${mutants.length}`);
	if (failures.length) throw new Error(`未观察到断言失败：${failures.join('、')}`);
} finally {
	removeCopies();
}
