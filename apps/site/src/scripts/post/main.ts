/** 文章页的客户端入口。每一项都是渐进增强：脚本不运行时页面完整可读。 */
import { setupShare, setupStamp } from './end.ts';
import { setupNotes } from './notes.ts';
import { setupReading } from './reading.ts';
import { setupTalk } from './talk.ts';
import { setupToc } from './toc.ts';
import { startTypeset } from './typeset.ts';

const article = document.querySelector<HTMLElement>('.ui-post');
const prose = article?.querySelector<HTMLElement>('.ui-prose');
if (article && prose) {
	setupToc(prose);
	setupNotes(prose);
	setupShare();
	setupStamp();
	setupTalk();
	const typesetting = startTypeset(article);
	setupReading(async () => {
		const engine = await typesetting;
		// 换字体后先等新字体就位再重排，否则引擎按新字宽算、浏览器还在用回退字体画。
		await document.fonts.load(getComputedStyle(prose).font, prose.textContent?.slice(0, 400));
		engine.restart();
	});
}
