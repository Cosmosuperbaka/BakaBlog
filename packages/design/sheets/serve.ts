/** 看样张用的本机静态服务：`/` 对应 dist/sheets，`/design/` 对应设计包的源文件。 */
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { extname, join, normalize, sep } from 'node:path';
import { designDir, outDir } from './page.ts';

const types: Record<string, string> = {
	'.css': 'text/css; charset=utf-8',
	'.html': 'text/html; charset=utf-8',
	'.js': 'text/javascript; charset=utf-8',
	'.json': 'application/json',
	'.png': 'image/png',
	'.svg': 'image/svg+xml',
	'.woff2': 'font/woff2',
};

/** 把请求路径落到某个根目录之内；越出根目录时返回 undefined。 */
function resolveIn(root: string, path: string): string | undefined {
	const file = normalize(join(root, path));
	return file === root || file.startsWith(root + sep) ? file : undefined;
}

const port = Number(process.env.PORT ?? 4400);
createServer(async (request, response) => {
	const { pathname } = new URL(request.url ?? '/', 'http://localhost');
	const path = decodeURIComponent(pathname);
	const file = path.startsWith('/design/')
		? resolveIn(designDir, path.slice('/design/'.length))
		: resolveIn(outDir, path.endsWith('/') ? `${path}index.html` : path);
	try {
		if (!file) throw new Error('路径越界');
		const body = await readFile(file);
		response.writeHead(200, {
			'content-type': types[extname(file)] ?? 'application/octet-stream',
			'cache-control': 'no-store',
		});
		response.end(body);
	} catch {
		response.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' });
		response.end('没有这个文件');
	}
}).listen(port, '127.0.0.1', () => {
	console.log(`样张服务已启动：http://127.0.0.1:${port}/`);
});
