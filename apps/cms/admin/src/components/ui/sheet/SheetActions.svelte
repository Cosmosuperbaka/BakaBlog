<script lang="ts">
import Copy from '@lucide/svelte/icons/copy';
import Download from '@lucide/svelte/icons/download';
import Pencil from '@lucide/svelte/icons/pencil';
import Plus from '@lucide/svelte/icons/plus';
import RefreshCw from '@lucide/svelte/icons/refresh-cw';
import Send from '@lucide/svelte/icons/send';
import Trash2 from '@lucide/svelte/icons/trash-2';
import Badge from '../Badge.svelte';
import Button from '../Button.svelte';
import Menu from '../Menu.svelte';
import Panel from '../Panel.svelte';
import SealButton from '../SealButton.svelte';

let stamped = $state(false);
let publishing = $state(false);
function publish() {
	publishing = true;
	stamped = false;
	setTimeout(() => {
		publishing = false;
		stamped = true;
	}, 900);
}
</script>

<div class="grid">
	<Panel title="按钮" description="primary 一处只放一个；secondary 是默认；ghost 用在行内与工具栏。">
		<div class="demo">
			<span class="demo-label">形制</span>
			<Button variant="primary" icon={Plus}>新建文章</Button>
			<Button icon={RefreshCw}>刷新</Button>
			<Button variant="ghost" icon={Download}>下载备份</Button>
			<Button variant="ghost" icon={Copy} label="复制" />
		</div>
		<div class="demo">
			<span class="demo-label">危险</span>
			<Button variant="primary" danger>永久删除</Button>
			<Button danger icon={Trash2}>移到回收站</Button>
			<Button variant="ghost" danger icon={Trash2} label="删除" />
		</div>
		<div class="demo">
			<span class="demo-label">状态</span>
			<Button variant="primary" busy>保存中</Button>
			<Button busy>处理中</Button>
			<Button variant="primary" disabled>不可用</Button>
			<Button disabled>不可用</Button>
		</div>
		<div class="demo">
			<span class="demo-label">紧凑</span>
			<Button size="sm" variant="primary">保存</Button>
			<Button size="sm" icon={Pencil}>编辑</Button>
			<Button size="sm" variant="ghost" icon={Pencil} label="编辑" />
			<Button size="sm" href="/ui.html">链接样式</Button>
		</div>
	</Panel>

	<Panel title="朱印与菜单" description="朱印只给发布这类有仪式感的动作，一屏最多一枚。">
		<div class="demo">
			<span class="demo-label">朱印（按下试试）</span>
			<SealButton busy={publishing} {stamped} onclick={publish}>发布</SealButton>
			<SealButton variant="yang">撤回</SealButton>
			<SealButton disabled>发布</SealButton>
		</div>
		<div class="demo">
			<span class="demo-label">下拉菜单</span>
			<Menu
				items={[
					{ label: '编辑', icon: Pencil },
					{ label: '复制链接', icon: Copy },
					{ label: '立即部署', icon: Send, disabled: true },
					'separator',
					{ label: '移到回收站', icon: Trash2, danger: true },
				]}
			/>
			<Menu label="导出" variant="secondary" align="start" items={[{ label: '导出为 ZIP' }, { label: '导出为 Markdown' }]} />
		</div>
		<div class="demo">
			<span class="demo-label">徽标</span>
			<Badge>草稿</Badge>
			<Badge tone="warn">定时</Badge>
			<Badge tone="ok" dot>已发布</Badge>
			<Badge tone="danger" dot>失败</Badge>
			<Badge tone="info">技术</Badge>
			<Badge tone="danger" solid>3</Badge>
			<Badge tone="neutral" solid>12</Badge>
		</div>
	</Panel>
</div>
