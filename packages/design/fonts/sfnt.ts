import { type Face, styles } from './faces.ts';

function slice(bytes: Buffer, offset: number, length: number) {
	if (offset + length > bytes.length) throw new Error('字体表超出文件边界');
	return bytes.subarray(offset, offset + length);
}

/** 只处理清单中的单字面 sfnt，表的内容始终作为数据。 */
function tables(sfnt: Buffer) {
	const result = new Map<string, Buffer>();
	for (let i = 0; i < sfnt.readUInt16BE(4); i++) {
		const pos = 12 + 16 * i;
		const tag = sfnt.toString('latin1', pos, pos + 4);
		result.set(tag, slice(sfnt, sfnt.readUInt32BE(pos + 8), sfnt.readUInt32BE(pos + 12)));
	}
	return result;
}

export function roleNames(original: Buffer, face: Face) {
	const name = tables(original).get('name');
	if (name?.readUInt16BE(0) !== 0) throw new Error('缺少受支持的 name 表');
	const records: { key: Buffer; value: Buffer }[] = [];
	for (let i = 0; i < name.readUInt16BE(2); i++) {
		const pos = 6 + i * 12;
		if (![0, 5, 13, 14].includes(name.readUInt16BE(pos + 6))) continue;
		records.push({
			key: slice(name, pos, 8),
			value: slice(
				name,
				name.readUInt16BE(4) + name.readUInt16BE(pos + 10),
				name.readUInt16BE(pos + 8),
			),
		});
	}
	const style = styles[face.weight] + (face.italic ? ' Italic' : '');
	for (const [id, text] of [
		[1, face.family],
		[2, style],
		[4, `${face.family} ${style}`],
		[6, `${face.family.replaceAll(' ', '')}-${style.replaceAll(' ', '')}`],
	] as const) {
		const key = Buffer.from([0, 3, 0, 1, 4, 9, 0, id]);
		records.push({ key, value: Buffer.from(text, 'utf16le').swap16() });
	}
	records.sort((a, b) => Buffer.compare(a.key, b.key));
	const header = Buffer.alloc(6 + 12 * records.length);
	header.writeUInt16BE(records.length, 2);
	header.writeUInt16BE(header.length, 4);
	let offset = 0;
	for (const [i, { key, value }] of records.entries()) {
		const pos = 6 + i * 12;
		key.copy(header, pos);
		header.writeUInt16BE(value.length, pos + 8);
		header.writeUInt16BE(offset, pos + 10);
		offset += value.length;
	}
	return Buffer.concat([header, ...records.map((r) => r.value)]);
}

export function checksum(bytes: Buffer) {
	let sum = 0;
	for (let i = 0; i < bytes.length; i += 4) {
		const word =
			i + 4 <= bytes.length
				? bytes.readUInt32BE(i)
				: ((bytes[i] ?? 0) << 24) + ((bytes[i + 1] ?? 0) << 16) + ((bytes[i + 2] ?? 0) << 8);
		sum = (sum + word) >>> 0;
	}
	return sum;
}
export function rewriteSfnt(subset: Buffer, name: Buffer, face: Face) {
	const entries = tables(subset);
	entries.set('name', name);
	const head = Buffer.from(entries.get('head') ?? []);
	head.writeUInt32BE(0, 8);
	entries.set('head', head);
	const os2 = Buffer.from(entries.get('OS/2') ?? []);
	os2.writeUInt16BE(face.weight, 4);
	entries.set('OS/2', os2);
	// 样式属性表引用的名字已经随改名去掉，留着它浏览器会逐个文件报错；单一字面用不到这张表。
	entries.delete('STAT');

	const tags = [...entries.keys()].sort();
	const count = tags.length;
	const header = Buffer.alloc(12 + 16 * count);
	subset.copy(header, 0, 0, 4);
	header.writeUInt16BE(count, 4);
	const selector = Math.floor(Math.log2(count));
	header.writeUInt16BE(16 * 2 ** selector, 6);
	header.writeUInt16BE(selector, 8);
	header.writeUInt16BE(16 * (count - 2 ** selector), 10);
	const buffers: Buffer[] = [header];
	let offset = header.length;
	let headOffset = 0;
	for (const [i, tag] of tags.entries()) {
		const bytes = entries.get(tag) as Buffer;
		const pos = 12 + i * 16;
		header.write(tag, pos, 4, 'latin1');
		header.writeUInt32BE(checksum(bytes), pos + 4);
		header.writeUInt32BE(offset, pos + 8);
		header.writeUInt32BE(bytes.length, pos + 12);
		if (tag === 'head') headOffset = offset;
		const padding = Buffer.alloc((4 - (bytes.length % 4)) % 4);
		buffers.push(bytes, padding);
		offset += bytes.length + padding.length;
	}
	const result = Buffer.concat(buffers);
	result.writeUInt32BE((0xb1b0afba - checksum(result)) >>> 0, headOffset + 8);
	return result;
}
