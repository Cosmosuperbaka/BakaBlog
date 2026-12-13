import { mount } from 'svelte';
import App from './App.svelte';
import '@bakablog/design/tokens.css';
import './generated/fonts.css';

const target = document.getElementById('app');
if (!target) throw new Error('缺少挂载点');
mount(App, { target });
