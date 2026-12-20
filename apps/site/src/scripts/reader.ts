/** 文章页与关于页的客户端入口。每一项都是渐进增强：脚本不运行时页面完整可读。 */
import { setupCopy } from './copy.ts';
import { setupTalk } from './talk.ts';
import { startTypeset } from './typeset.ts';

setupCopy(document);
setupTalk();
void startTypeset();
