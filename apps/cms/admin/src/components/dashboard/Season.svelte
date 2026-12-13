<script lang="ts">
/**
 * 概览左上角的一点装饰：当月的花神题在一柄团扇上，旁边是今天的日期。
 * 十二花神与前台的花历同一套（正月梅、二月杏、三月桃……）。
 */
let { now = new Date() }: { now?: Date } = $props();

const flowers = [
	'梅花',
	'杏花',
	'桃花',
	'牡丹',
	'石榴',
	'荷花',
	'蜀葵',
	'桂花',
	'菊花',
	'芙蓉',
	'山茶',
	'水仙',
];
const months = ['正', '二', '三', '四', '五', '六', '七', '八', '九', '十', '十一', '腊'];
const weekdays = ['日', '一', '二', '三', '四', '五', '六'];
const flower = $derived(flowers[now.getMonth()] ?? '');
const month = $derived(`${months[now.getMonth()]}月`);
</script>

<div class="season">
	<div class="pt-fan fan" aria-hidden="true">
		<div class="pt-fan__face"><span class="glyph">{flower}</span></div>
	</div>
	<div class="text">
		<p class="month">{month} · {flower}</p>
		<p class="date">
			<time datetime={now.toISOString().slice(0, 10)}>{now.getMonth() + 1}月{now.getDate()}日</time>
			星期{weekdays[now.getDay()]}
		</p>
	</div>
</div>

<style>
	.season {
		display: flex;
		align-items: center;
		gap: var(--s-5);
	}
	.fan {
		--pt-fan-size: 5.5rem;
		flex: none;
		margin-block-end: calc(var(--pt-fan-size) * -0.2);
	}
	.glyph {
		color: light-dark(var(--leaf-deep), var(--ink-soft));
		font-family: var(--f-kai);
		font-size: 1.35rem;
		line-height: 1.1;
		letter-spacing: 0.15em;
		writing-mode: vertical-rl;
	}
	.text {
		display: grid;
		gap: 0.3rem;
	}
	.month {
		font-family: var(--f-display);
		font-size: var(--fs-2);
		letter-spacing: 0.18em;
	}
	.date {
		color: var(--ink-soft);
		font-family: var(--f-kai);
		font-weight: var(--w-kai);
		letter-spacing: 0.08em;
	}
</style>
