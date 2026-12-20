/** 验收样文，各字族分别代表正文、标题、西文题名和一行代码。 */
export const sample =
	'雨停以后，我们沿着河堤慢慢走。昨夜涨起的水已经退了，石桥边还留着一条浅色的线。桥下有人收伞，屋檐上的雨滴一颗颗落进水里。“再等五分钟，”她说，“山后就会有光。”我把这句话写在笔记的第一页。\n' +
	'回到书桌前，我把相机里的照片拷进电脑。第一张拍于 06:45，最后一张拍于 08:10；天气栏写着 18℃，风从东南吹来。用 Node.js 26 生成的相册只有一页，标题叫《沿河散步》。打开页面时，省略号……、破折号——和书名号都应当落在合适的位置。\n' +
	'临睡前我又读了一遍。照片里没有拍到那只飞走的鸟，可是隔着屏幕，好像仍然能听见它的叫声。';
export const sampleUsage = {
	'Baka Serif': sample,
	'Baka Serif Bold': sample,
	'Baka Serif Black': sample,
	'Baka Fraunces': 'Archive, 2026',
	'Baka Mono': 'const path = "/photos/2026"; // 鸟瞰',
} as const;
