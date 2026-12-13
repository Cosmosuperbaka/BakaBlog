import { mount } from 'svelte';
import App from './App.svelte';
import '@bakablog/design/tokens.css';
import '@bakablog/design/patterns.css';
import fontsUrl from './generated/fonts.css?url';
import './styles/base.css';

const target = document.getElementById('app');
if (!target) throw new Error('缺少挂载点');
mount(App, { target });

// 动态插入的同源样式表不阻塞首帧，字体到达前沿用系统回退。
const fonts = document.createElement('link');
fonts.rel = 'stylesheet';
fonts.href = fontsUrl;
document.head.append(fonts);
