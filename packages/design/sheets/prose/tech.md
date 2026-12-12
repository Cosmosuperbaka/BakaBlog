浏览器排一段文字，用的是贪心算法：一行能塞多少塞多少，塞不下就换行。它快，但不回头看——上一行松了还是紧了，下一行并不关心。英文靠连字符和词距还能遮掩一下，中文没有词距可以调，松紧全写在字缝里。

我想要的是另一种做法：先把整段读完，算出每一行在哪里断最匀称，再把结果交给浏览器。核心只有一个函数 `compose(paragraph, measure)`，返回每一行的起止位置和这一行要收掉多少标点。

这篇记录这个排版引擎是怎么一步步写出来的，以及中间踩过的几个坑。代码都是 TypeScript，跑在构建期和浏览器里各一份。

## 浏览器为什么排不好中文

先看问题。同样一段话，浏览器排出来常有三种毛病：行尾的标点被挤到下一行行首（禁则没做全）；一行里连着三个全角标点，中间空得像缺了字；最后一行只剩一个字，孤零零地挂在那里。

> [!NOTE] 不是浏览器的错
> 网页的断行要在用户拖动窗口的那一刻重新算完，贪心算法是不得不做的取舍。我们的博客是静态的，版心固定，完全可以把这件事挪到构建期去做。

CSS 这几年其实补了不少能力：`line-break: strict` 管禁则，`text-spacing-trim` 管标点挤压，`text-wrap: pretty` 管末行。但它们各管各的，也不保证不同浏览器结果一致。我希望同一篇文章在任何地方打开，每一行都断在同一个位置。

## 盒子、胶水与罚分

Knuth 和 Plass 在 1981 年给 TeX 设计的断行算法[^kp]，把一段文字看成一串盒子（字）、胶水（可伸缩的空隙）和罚分（可以断开的位置）。中文的情形更简单：每个汉字是一个盒子，字与字之间都可以断，只有标点附近有规矩。

```ts title="src/compose.ts" {6-8,12}
export function compose(paragraph: Item[], measure: number): Line[] {
	const breaks: Break[] = [{ at: 0, demerits: 0, previous: null }];
	for (const [i, item] of paragraph.entries()) {
		if (!item.breakable) continue;
		for (const from of breaks) {
			const width = measureBetween(paragraph, from.at, i);
			const ratio = (measure - width) / stretchBetween(paragraph, from.at, i);
			if (ratio < -1) continue; // 压不进去，这个起点作废
			const demerits = from.demerits + badness(ratio) ** 2 + item.penalty;
			candidates.push({ at: i, demerits, previous: from });
		}
	}
	return trace(best(candidates));
}
```

每一种断法都有一个“难看程度”。设第 $i$ 行的伸缩比为 $r_i$，它的劣度是

$$
b_i = 100\,\lvert r_i \rvert^{3}, \qquad D = \sum_{i=1}^{n} \left( b_i + p_i \right)^{2}
$$

整段的总劣度 $D$ 最小的那一组断点，就是我们要的结果。动态规划只需要保留每个位置上最好的几条路径，一段五百字的文字，算一遍不到一毫秒。

| 做法           | 行尾 | 标点挤压         | 末行 | 万字耗时 |
| -------------- | :--: | ---------------- | :--: | -------: |
| 浏览器默认     | 参差 | 不挤压           | 不管 |       无 |
| 逐行贪心       | 整齐 | 行内             | 不管 |     3 ms |
| 整段最优       | 整齐 | 行内与行端       | 避开 |    11 ms |
| 整段最优加悬挂 | 整齐 | 行内、行端与悬挂 | 避开 |    14 ms |

### 标点挤压的几条规矩

中文标点的字身是一整个字宽，可字面只占一半。两个标点挨在一起时，中间就空出半个字。挤压的规矩大致是：

1. 行内连续的标点，相邻的那一侧各收半个字。
2. 行首的开括号、行尾的句号与逗号，可以收到半字宽。
   - 收不收由当前这一行是否需要压缩决定；
   - 宽松的行宁可不收，留着给后面的行用。
3. 句号和逗号可以悬挂到版心外面，但一段里最多挂一次。

> [!TIP]
> 规矩写成一张表比写成一堆 `if` 好维护。表里每一行是“前一个字符的类别、后一个字符的类别、可以收掉多少”。

第一版我把挤压量算错了一处，开括号在行首时收的是右侧而不是左侧：

```diff
@@ 行首的开括号 @@
-const trim = isLineStart(i) ? right(glyph) : 0;
+const trim = isLineStart(i) ? left(glyph) : 0;
```

> [!WARNING] 字宽要从字体里读
> 不同字体的标点字面位置差别很大。霞鹜新致宋的句号偏左下，楷体的句号几乎居中，用同一套挤压量会出事。

## 字宽表

引擎在构建期跑，不能量页面，所以每款字体要先导出一张字宽表：每个字符的前进宽度，按码位排好、相邻同宽的并成一段。导出脚本大概是这样：

```sh
pnpm --filter @bakablog/design fonts:tables --out dist/tables
```

一张表压缩后只有几 KB，浏览器里加载它的成本比量一次 DOM 还低。表的格式长这样：

```json
{ "unitsPerEm": 1000, "advances": [[19968, 20902, 1000], [65292, 1, 1000]] }
```

:::details[为什么不直接用 canvas 量字宽]
`measureText` 要等字体加载完才准，而且每个字都要调一次；静态站点在构建时就知道全站用到哪些字，一次导出最省事。canvas 留给读者自己换了系统字体的情形兜底。
:::

整个流程画出来是这样的：

```mermaid
flowchart LR
  源字体 --> 子集化 --> 字宽表
  文章 --> 渲染器 --> compose --> 页面
  字宽表 --> compose
```

![贪心断行与整段最优断行的对比](/media/lines/lines.svg#wide "左边是浏览器默认的贪心断行，右边是整段最优")

还没做完的事：

- [x] 汉字与全角标点的字宽表
- [x] 行内与行端的标点挤压
- [ ] 西文单词的连字符
- [ ] 读者换成系统字体时的兜底

上一篇讲了为什么要自己托管字体，和这篇是连着的：

[用 SQLite 存下一切](/posts/sqlite-everything/)

> [!IMPORTANT]
> 排版引擎只决定每一行在哪里断。字号、行高、版心都由样式表决定，引擎接管前后必须一致，否则读者会看到页面跳一下。

最后说一句，Knuth 的论文里有一句话我很喜欢，大意是：好的断行，读者是看不出来的。

[^kp]: Donald E. Knuth, Michael F. Plass. _Breaking Paragraphs into Lines_. Software: Practice and Experience, 1981.
