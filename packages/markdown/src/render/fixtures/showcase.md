## 雨停以后

早班车绕过河港，
沿岸的门扇才一扇扇打开。窗玻璃上留着一行小字：**注意：**潮水会把脚印带走。隔壁有人把~~昨日：~~划掉，写上了*今天：*两字。

我把{汐|しお}念得很轻。==第一声鸟鸣==过去，||藏在**船舷**下的小猫||才肯探头。收音机上有个 <kbd>AM</kbd> 键，旁边贴着 <abbr title="调幅广播">AM</abbr> 的说明。旧票有 <del>六点</del> 与 <ins>七点</ins> 两个时间，船名被人用 <mark>蓝笔</mark> 圈过。水样的标签写着 H<sub>2</sub>O，玻璃面积以 m<sup>2</sup> 计。

海风从东边来，  
船从西边走。<br>这是我记在本子里的第三次交错。[^潮表]

![退潮后露出的三级石阶](/media/demo-steps/steps.jpg "七点十六分，最下面一级还湿着。")

[![岸边的修船铺](/media/demo-yard/yard.jpg#wide "卷帘门只升了一半。")](/media/demo-yard/yard.jpg)

![隔着芦苇看水面](/media/demo-reeds/reeds.jpg#full)

![窗边的罗盘](/media/demo-compass/compass.jpg "指针稍稍向东")
![搪瓷杯上的刻度](/media/demo-cup/cup.jpg "杯沿缺了一角")
![航线草图](/media/demo-map/map.png "用铅笔画的航线")

手记里也有小图 ![潮位记号](/media/demo-sign/sign.png)，它只占一行中的一小块。

猜猜下一班船几点到。答案在 ||https://example.com/timetable||。

> 你可以等一班船，也可以等河水自己回来。
> —— _摆渡人的笔记_，[河港卷](/notes/harbor/)

> 老船工把椅子留在屋檐下。

:::poem
石阶记得雨，
*芦苇*记得风。

灯塔亮起之前，
归舟已经靠岸。
:::

### 记录潮位

传感器把读数写进队列，字段形如 key:value。有疑问可看[采集说明](https://example.com/manual)、[这一节](#记录潮位)，或[写信](mailto:reader@example.com)。协议里的 :reading[raw] 原样抄在这里。

```ts title="记录 \"潮位\".ts" {2,4-6}
const marks = [12, 18, 17];
const latest = marks.at(-1);

function format(level: number) {
	return String(level) + ' cm';
}
```

```diff
@@ 今日水尺 @@
-十八厘米
+十七厘米
```

```
舱门 <半开>，指示灯 & 记录仪均正常。
```

```ship-log
07:16 第一声汽笛
```

调试时按行查看 `marks.at(-1)`。记录之间的平均间隔为 $\Delta t$，采样均值写成

$$\bar h = \frac{1}{n}\sum_{i=1}^n h_i .$$

```mermaid
flowchart LR
  水尺 --> 采集器 --> 日志
```

| 时刻 |  潮位 | 状态 |
| :--- | ----: | :--: |
| 七点 | 18 cm | 回落 |
| 八点 | 17 cm | 平稳 |

- [x] 核对水尺零点
- [ ] 更换记录纸

> [!NOTE] 值班手记
> 靠岸前先把时间对准。

> [!TIP]
> 写上刻度的单位。

> [!IMPORTANT]
> 干湿交界处读数要等水面平静。

> [!WARNING]
> 雨天石阶很滑。

> [!CAUTION]
> 船靠稳再上岸。

::::details[查看原始记录]
第一份记录留下了空白，第二份才有读数。

:::details
备用记录纸在抽屉最底层。
:::
::::

<details open>
<summary>当时的天气</summary>

雨在七点之前停了，云还很低。

</details>

#### 留给下一班船

::bilibili{id=BV1xx411c7mD}

::youtube{id=dQw4w9WgXcQ}

[读上次的河港手记](/posts/harbor-notes/)

::unknown[旧日志里的记号]

旧标签 <blink>靠岸</blink> 在纸上还看得清。<!-- 排版时留给自己的记号 -->

[^潮表]: 时间按岸上的挂钟记录，和[潮汐表](/notes/tide-table/)差了两分钟。
