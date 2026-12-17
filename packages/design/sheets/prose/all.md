## 二级标题：章节

### 三级标题：小节

#### 四级标题：段落之上的小题

正文段落。中文与 English、数字 2026 之间由排版留出间距。行内有*强调换楷体*、**着重加着重号**、**中英混排的 Markdown 着重**、`inline code`、<kbd>Ctrl</kbd> + <kbd>K</kbd>、==高亮的金泥==、~~删除的旧话~~与 <ins>补上的新话</ins>、<abbr title="超文本标记语言">HTML</abbr>、H<sub>2</sub>O 与 m<sup>2</sup>、注音 {汐|しお}，以及一个脚注[^一]。

链接分三种：[站内文章](/posts/harbor-notes/)、[外部网站](https://example.com/manual)、[写信](mailto:reader@example.com)。剧透遮住时：||藏在船舷下的小猫||；显现后见下一段。行内小图 ![潮位记号](/media/sign/sign.svg) 只占一字多宽。

很长的地址会在任意处折行：https://example.com/a/very/long/path/that/keeps/going/and/going/without/any/natural/break/point

## 列表

- 无序列表的第一项
- 第二项，文字比较长，折到第二行时要和第一行的文字对齐，而不是和记号对齐，这样一眼能看出它属于同一项。
  - 嵌套的无序列表
  - 嵌套的第二项
- 第三项

1. 有序列表
2. 第二项
   1. 嵌套的有序列表
   2. 第二项
3. 第三项

- [x] 已完成的任务
- [ ] 未完成的任务
- [ ] 很长的未完成任务，同样要在折行时和第一行文字对齐，复选框挂在缩进里

## 引用与诗

> 普通引用，楷体，左侧一道石绿竖线。
>
> 第二段引文，段与段之间空半行。

> 你可以等一班船，也可以等河水自己回来。
> —— _摆渡人的笔记_，[河港卷](/notes/harbor/)

:::poem
石阶记得雨，
*芦苇*记得风。

灯塔亮起之前，
归舟已经靠岸。这一句特别长，长到在窄屏上一定会折行，折下去的部分要挂一字。
:::

## 提示块

> [!NOTE]
> 说明：补充背景，不影响主线。

> [!TIP] 自定义标题的技巧
> 技巧：顺手就能用上的做法。

> [!IMPORTANT]
> 要点：读者必须知道的事。

> [!WARNING]
> 注意：可能出问题的地方。

> [!CAUTION]
> 危险：会丢数据或不可撤销的操作。

## 折叠

:::details[收起的折叠]
里面的内容。
:::

<details open>
<summary>展开的折叠，里面还嵌着一层</summary>

展开后的正文。

:::details
没有写标题的折叠显示“展开”。
:::

</details>

## 代码

调用 `compose(paragraph, measure)` 之前先读字宽表。

```ts title="src/typeset/compose.ts" {2,4-5}
const lines = compose(paragraph, { measure: 36, hang: true });
for (const line of lines) {
	// 每一行交给浏览器去画
	render(line.start, line.end, line.squeeze);
}
```

```diff
@@ 第 12 行 @@
-const trim = right(glyph);
+const trim = left(glyph);
 return trim;
```

```
没有写语言的代码块：只有正文色，也没有块头。这一行故意写得很长很长很长，好看出窄屏上能不能横向滑动，以及滑动的提示是否明显。
```

```python title="一个很长的文件名用来测试块头在窄屏上的折行.py"
def badness(ratio: float) -> float:
    return 100 * abs(ratio) ** 3  # 劣度随伸缩比的三次方增长
```

## 公式

行内公式 $E = mc^2$ 与 $\sum_{i=1}^n b_i$ 嵌在正文里。独立公式：

$$
D = \sum_{i=1}^{n} \left( b_i + p_i \right)^{2}
$$

写错的公式按原文显示：$\frac{1}{$。

## 表格

| 做法       | 行尾 | 标点挤压   | 万字耗时 |
| ---------- | :--: | ---------- | -------: |
| 浏览器默认 | 参差 | 不挤压     |       无 |
| 逐行贪心   | 整齐 | 行内       |     3 ms |
| 整段最优   | 整齐 | 行内与行端 |    11 ms |

| 字体 | 字重 | 子集数 | 汉字数 | 标点数 | 西文字符 |    体积 | 首屏 | 预加载 | 备注     |
| ---- | ---: | -----: | -----: | -----: | -------: | ------: | :--: | :----: | -------- |
| 宋体 |  300 |     91 |   8105 |    214 |      412 | 2.31 MB |  是  |   是   | 标题     |
| 宋体 |  400 |    200 |   8105 |    214 |      412 | 3.02 MB |  是  |   是   | 正文     |
| 楷体 |  500 |    188 |   8105 |    214 |      412 | 2.88 MB |  否  |   否   | 低密度屏 |

## 分隔线

上一段。

---

下一段。

## 图

![退潮后露出的三级石阶](/media/sea/sea.svg "普通图带图注")

![海鸥掠过海面](/media/gulls/gulls.svg#wide "宽图：比正文宽")

![芦苇后面的水面](/media/reeds/reeds.svg#full "通栏图：铺满纸面")

![没有图注的普通图](/media/back/back.svg)

![窗边的罗盘](/media/shell/shell.svg "两张一组")
![搪瓷杯上的刻度](/media/ticket/ticket.svg "宽高比不同")

![贝壳](/media/shell/shell.svg "三张一组")
![船票](/media/ticket/ticket.svg "船票")
![窗外](/media/window/window.svg "窗外")

## 视频与文章卡片

::bilibili{id=BV1xx411c7mD}

::youtube{id=dQw4w9WgXcQ}

[读上次的河港手记](/posts/harbor-notes/)

[用 SQLite 存下一切](/posts/sqlite-everything/)

## 图表与按原文显示

### 流程图

```mermaid
flowchart TD
  accTitle: 文章从草稿到上线
  accDescr: 先预览，再检查。发现问题时回到草稿修改。
  subgraph 写作
    A[整理河港手记] --> B[预览 Markdown]
  end
  B --> C{检查通过？}
  C -->|通过| D([发布])
  C -.->|修改| A
```

### 时序图

```mermaid
sequenceDiagram
  actor 读者
  读者->>页面: 打开文章
  页面->>+引擎: compose()
  Note over 引擎: 等待字体就绪
  引擎-->>-页面: 返回断行位置
  页面-->>读者: 显示正文
```

### 状态图

```mermaid
stateDiagram-v2
  [*] --> 草稿
  草稿 --> 定时: 选择日期
  定时 --> 已发布: 到达发布时间
  已发布 --> 草稿: 撤回
  草稿 --> [*]: 丢弃
```

### 类图

```mermaid
classDiagram
  class 文章 {
    +String 标题
    +预览()
  }
  class 短记
  内容 <|-- 文章
  内容 <|-- 短记
  文章 "1" *-- "多" 修订 : 保存
```

### 实体关系图

```mermaid
erDiagram
  作者 ||--o{ 文章 : 撰写
  文章 }o--o{ 标签 : 归类
  文章 {
    int id PK
    string title
    date published
  }
```

### 源码回退

```mermaid
pie
  "已发布" : 8
  "草稿" : 2
```

::unknown[旧日志里的记号]

不认识的行内指令 :reading[raw] 原样留着。

[^一]: 脚注的内容，可以有[链接](https://example.com/)，也可以很长：长到折成两行，第二行要和第一行的文字对齐，编号挂在左边。
