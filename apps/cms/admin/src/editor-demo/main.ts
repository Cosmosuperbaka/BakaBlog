/** 编辑器的演示页，只在开发服务器上用，不在正式构建的入口里。地址加 `?theme=dark` 看夜间。 */
import '@bakablog/design/tokens.css';
import '../generated/fonts.css';
import { mount } from 'svelte';
import Demo from './Demo.svelte';

const theme = new URLSearchParams(location.search).get('theme');
if (theme === 'dark' || theme === 'light') document.documentElement.dataset.theme = theme;

const target = document.getElementById('demo');
if (!target) throw new Error('缺少挂载点');
mount(Demo, { target });
