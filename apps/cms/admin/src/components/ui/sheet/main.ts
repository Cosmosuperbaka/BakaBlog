// 控件样张页的入口：只在开发服务里打开 /ui.html 查看，构建只打包 index.html，不会带上它。
import { mount } from 'svelte';
import '@bakablog/design/tokens.css';
import '@bakablog/design/patterns.css';
import '../../../generated/fonts.css';
import '../../../styles/base.css';
import Sheet from './Sheet.svelte';

const target = document.getElementById('sheet');
if (!target) throw new Error('缺少挂载点');
mount(Sheet, { target });
