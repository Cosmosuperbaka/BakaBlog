/**
 * 准备管理界面用的字体：按 unicode-range 分片的完整字体写进 public/fonts，
 * 对应的 @font-face 与回退字体声明写进 src/generated/fonts.css。两处都是生成物，不进 Git。
 */
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { buildFullFonts } from '@bakablog/design/fonts';

const root = join(import.meta.dirname, '..');
const fonts = await buildFullFonts({ outDir: join(root, 'public/fonts'), publicPath: '/fonts/' });
await mkdir(join(root, 'src/generated'), { recursive: true });
await writeFile(join(root, 'src/generated/fonts.css'), `${fonts.css}\n${fonts.fallbackCss}\n`);
