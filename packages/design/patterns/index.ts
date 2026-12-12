/**
 * 纹样的出口。大面积、多处复用的纹样做成 patterns.css 里的类加蒙版素材；
 * 每处形状不同或要随滚动动起来的（流水、月相）由这里的函数在构建时生成内联图。
 * 分享图要的写死色值的版本：leafArt、stream({ paint })、sealArt。
 */

export { type LeafArtOptions, leafArt } from './leaf.ts';
export { type MoonOptions, moon } from './moon.ts';
export { type Palette, pick, readPalette, type Scheme } from './palette.ts';
export { type SealShape, sealArt } from './seal.ts';
export { type StreamKind, type StreamOptions, type StreamPaint, stream } from './stream.ts';

/**
 * 「贴箔」入场要的遮罩：放进 .pt-leaf 的第一个子元素。四层遮罩各盖住一批箔片，
 * 按先后淡出，箔片就一批批地贴上去。只在要播放入场的那一次放进去。
 */
export const leafLay =
	'<span class="pt-leaf-lay" aria-hidden="true"><i></i><i></i><i></i><i></i></span>';
