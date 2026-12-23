import type { Server } from 'node:http';

/**
 * 不再接新请求，等手头的传完再收尾；到点还没传完的直接断开。
 * 容器一般只等十秒，超过就被强行结束，数据库来不及好好关上。
 */
export function shutdown(server: Server, finish: () => Promise<void>, patience = 3000) {
	const { promise, resolve, reject } = Promise.withResolvers<void>();
	const timer = setTimeout(() => server.closeAllConnections(), patience);
	server.close(() => {
		clearTimeout(timer);
		finish().then(resolve, reject);
	});
	return promise;
}
