'use strict';
const zlib = require('zlib');
const limit = 128 * 1024 * 1024;
function check(ok) {
  if (!ok) throw Error('Unsupported BBPort menu TPF layout');
}

// Bloodborne PS4, UTF-16 names, fixed 36-byte records, no float metadata.
// Keep the GPU payload opaque, including mipmaps, and copy its own dimensions.
function read(file) {
  const pos = file.indexOf('DCA\0', 44) + 8;
  check(file.toString('latin1', 0, 4) === 'DCX\0' && file.toString('latin1', 40, 44) === 'DFLT' &&
    pos >= 68 && pos <= 256);
  const bytes = zlib.inflateSync(file.subarray(pos), { maxOutputLength: limit });
  const count = bytes.readUInt32LE(8), start = bytes.readUInt32LE(16);
  // Some writers count the zero alignment after the UTF-16 names as data.
  const pad = bytes.readUInt32LE(4) - (bytes.length - start);
  check(bytes.length === file.readUInt32BE(28) && bytes.toString('latin1', 0, 4) === 'TPF\0' &&
    bytes.readUInt32LE(12) === 0x10304 && count > 0 && count <= 4096 && start >= 16 + count * 36 &&
    pad >= 0 && pad < 16 && bytes.subarray(start - pad, start).every(v => v === 0));
  const rows = new Map(), names = new Set();
  let cursor = start;
  for (let i = 0; i < count; i++) {
    const p = 16 + 36 * i, size = bytes.readUInt32LE(p + 4), nameAt = bytes.readUInt32LE(p + 24);
    check(bytes.readUInt32LE(p) === cursor && size > 0 && size % 4 === 0 && cursor + size <= bytes.length &&
      bytes.readUInt32LE(p + 28) === 0 && !(nameAt % 2) && nameAt >= 16 + count * 36);
    let at = nameAt;
    while (at + 2 <= start && at - nameAt < 1024 && bytes.readUInt16LE(at)) at += 2;
    check(at + 2 <= start && at > nameAt && bytes.readUInt16LE(at) === 0);
    const name = bytes.toString('utf16le', nameAt, at);
    check(!names.has(name.toLowerCase()));
    names.add(name.toLowerCase());
    const meta = Buffer.from(bytes.subarray(p + 8, p + 36));
    meta.writeUInt32LE(0, 16);
    rows.set(name, { meta, data: bytes.subarray(cursor, cursor + size) });
    cursor += size;
  }
  check(cursor === bytes.length);
  return { rows, header: file.subarray(0, pos) };
}

function encode(header, rows) {
  check(rows.size > 0 && rows.size <= 4096);
  const names = [...rows.keys()].sort();
  const table = 16 + 36 * names.length;
  const start = 16 * Math.ceil(names.reduce((n, name) => n + name.length * 2 + 2, table) / 16);
  const size = names.reduce((n, name) => n + rows.get(name).data.length, start);
  check(size <= limit && new Set(names.map(n => n.toLowerCase())).size === names.length);
  const bytes = Buffer.alloc(size);
  bytes.write('TPF');
  bytes.writeUInt32LE(size - start, 4);
  bytes.writeUInt32LE(names.length, 8);
  bytes.writeUInt32LE(0x10304, 12);
  let nameAt = table, cursor = start, p = 16;
  for (const name of names) {
    const { meta, data } = rows.get(name);
    bytes.writeUInt32LE(cursor, p);
    bytes.writeUInt32LE(data.length, p + 4);
    meta.copy(bytes, p + 8);
    bytes.writeUInt32LE(nameAt, p + 24);
    nameAt += bytes.write(name, nameAt, 'utf16le') + 2;
    cursor += data.copy(bytes, cursor);
    p += 36;
  }
  const dcx = Buffer.from(header), compressed = zlib.deflateSync(bytes);
  dcx.writeUInt32BE(size, 28);
  dcx.writeUInt32BE(compressed.length, 32);
  return Buffer.concat([dcx, compressed]);
}

function equal(a, b) {
  return a === b || !!(a && b && a.meta.equals(b.meta) && a.data.equals(b.data));
}
function merge(original, previous, incoming) {
  const { header, rows: base } = read(original);
  const left = read(previous).rows, right = read(incoming).rows;
  for (const name of base.keys()) check(left.has(name) && right.has(name));
  const result = new Map(left);
  let conflicts = 0;
  for (const [name, next] of right) {
    const old = left.get(name), orig = base.get(name);
    if (equal(next, orig) || equal(next, old)) continue;
    if (!equal(old, orig)) conflicts++;
    result.set(name, next);
  }
  const matches = rows => rows.size === result.size && [...result].every(([k, v]) => equal(v, rows.get(k)));
  const file = matches(right) ? incoming : matches(left) ? previous : encode(header, result);
  return { file, count: result.size, conflicts };
}

function register(context, t) {
  require('./overlay')(context, t, 'menu', /[\\/]menu[\\/]([a-z0-9_]+\.tpf\.dcx)$/i, merge);
}
module.exports = { read, encode, merge, register };
