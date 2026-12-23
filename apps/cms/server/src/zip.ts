import { createReadStream } from 'node:fs';
import { crc32 } from 'node:zlib';

export interface ArchiveFile {
	name: string;
	path: string;
	size: number;
}

/** 32 位与 16 位的字段写满，表示真正的数在 ZIP64 的扩展里。 */
const full = { long: 0xffffffff, short: 0xffff };

/**
 * 文件按块直写，校验值放在条目末尾，只保留中央目录。图片已经压缩，使用 ZIP 的存储方式。
 * large 与 many 是改用 ZIP64 的大小与文件数，默认就是普通格式装不下的那一刻。
 */
export async function* zip(
	files: ArchiveFile[],
	time: Date,
	{ large = full.long, many = full.short } = {},
) {
	const directory: Buffer[] = [];
	let offset = 0;
	const date =
		((Math.min(2107, Math.max(1980, time.getUTCFullYear())) - 1980) << 9) |
		((time.getUTCMonth() + 1) << 5) |
		time.getUTCDate();
	const clock =
		(time.getUTCHours() << 11) | (time.getUTCMinutes() << 5) | (time.getUTCSeconds() >> 1);
	function extra(values: number[]) {
		if (!values.length) return Buffer.alloc(0);
		const b = Buffer.alloc(4 + 8 * values.length);
		b.writeUInt16LE(1);
		b.writeUInt16LE(b.length - 4, 2);
		for (const [i, value] of values.entries()) b.writeBigUInt64LE(BigInt(value), 4 + i * 8);
		return b;
	}
	for (const file of files) {
		const name = Buffer.from(file.name);
		const big = file.size >= large;
		const far = offset >= large;
		const fields = big ? [file.size, file.size] : [];
		const localExtra = extra(fields);
		const version = big || far ? 45 : 20;
		const local = Buffer.alloc(30);
		local.writeUInt32LE(0x04034b50);
		local.writeUInt16LE(version, 4);
		local.writeUInt16LE(0x808, 6);
		local.writeUInt16LE(clock, 10);
		local.writeUInt16LE(date, 12);
		local.writeUInt32LE(big ? full.long : 0, 18);
		local.writeUInt32LE(big ? full.long : 0, 22);
		local.writeUInt16LE(name.length, 26);
		local.writeUInt16LE(localExtra.length, 28);
		yield Buffer.concat([local, name, localExtra]);
		let crc = 0,
			size = 0;
		for await (const chunk of createReadStream(file.path)) {
			crc = crc32(chunk, crc);
			size += chunk.length;
			yield chunk as Buffer;
		}
		if (size !== file.size) throw new Error('备份文件大小发生变化');
		const tail = Buffer.alloc(big ? 24 : 16);
		tail.writeUInt32LE(0x08074b50);
		tail.writeUInt32LE(crc, 4);
		if (big) {
			tail.writeBigUInt64LE(BigInt(size), 8);
			tail.writeBigUInt64LE(BigInt(size), 16);
		} else {
			tail.writeUInt32LE(size, 8);
			tail.writeUInt32LE(size, 12);
		}
		yield tail;
		const central = Buffer.alloc(46);
		const extension = extra(far ? [...fields, offset] : fields);
		central.writeUInt32LE(0x02014b50);
		central.writeUInt16LE(version, 4);
		central.writeUInt16LE(version, 6);
		central.writeUInt16LE(0x808, 8);
		central.writeUInt16LE(clock, 12);
		central.writeUInt16LE(date, 14);
		central.writeUInt32LE(crc, 16);
		central.writeUInt32LE(big ? full.long : size, 20);
		central.writeUInt32LE(big ? full.long : size, 24);
		central.writeUInt16LE(name.length, 28);
		central.writeUInt16LE(extension.length, 30);
		central.writeUInt32LE(far ? full.long : offset, 42);
		directory.push(Buffer.concat([central, name, extension]));
		offset += local.length + name.length + localExtra.length + size + tail.length;
	}
	let length = 0;
	for (const header of directory) {
		yield header;
		length += header.length;
	}
	const wide = offset >= large || length >= large || files.length >= many;
	if (wide) {
		const end = Buffer.alloc(56);
		end.writeUInt32LE(0x06064b50);
		end.writeBigUInt64LE(44n, 4);
		end.writeUInt16LE(45, 12);
		end.writeUInt16LE(45, 14);
		for (const [i, n] of [files.length, files.length, length, offset].entries())
			end.writeBigUInt64LE(BigInt(n), 24 + 8 * i);
		yield end;
		const locator = Buffer.alloc(20);
		locator.writeUInt32LE(0x07064b50);
		locator.writeBigUInt64LE(BigInt(offset + length), 8);
		locator.writeUInt32LE(1, 16);
		yield locator;
	}
	const end = Buffer.alloc(22);
	end.writeUInt32LE(0x06054b50);
	end.writeUInt16LE(wide ? full.short : files.length, 8);
	end.writeUInt16LE(wide ? full.short : files.length, 10);
	end.writeUInt32LE(wide ? full.long : length, 12);
	end.writeUInt32LE(wide ? full.long : offset, 16);
	yield end;
}
