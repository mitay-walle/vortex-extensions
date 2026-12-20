'use strict';
const { archive, pack } = require('./params');

const limit = 128 * 1024 * 1024;
function check(ok) {
  if (!ok) throw Error('Unsupported or ambiguous Bloodborne BND4 bundle');
}

function read(file) {
  const { header, bytes, files } = archive(file, null, limit);
  check(bytes.readUInt32LE(48) === 0x7401 && bytes.readBigUInt64LE(56) === 0n);
  const end = Number(bytes.readBigUInt64LE(40));
  const entries = new Map(), ids = new Set();
  for (const { p, id, buf, offset } of files) {
    const start = bytes.readUInt32LE(p + 32);
    check(start >= 64 + files.length * 36 && !(start % 2) && end <= offset &&
      bytes.readUInt32LE(p) === 64 && bytes.readInt32LE(p + 4) === -1);
    let at = start;
    while (at + 2 <= end && at - start < 2048 && bytes.readUInt16LE(at)) at += 2;
    check(at + 2 <= end && bytes.readUInt16LE(at) === 0);
    const name = bytes.toString('utf16le', start, at);
    const key = name.toLowerCase();
    check(name.length > 0 && !ids.has(id) && !entries.has(key));
    ids.add(id);
    entries.set(key, { name, id, buf });
  }
  return { header, prefix: bytes.subarray(0, 64), entries };
}

function encode({ header, prefix }, entries) {
  check(entries.length > 0 && entries.length <= 16384);
  const start = 64 + 36 * entries.length;
  const end = entries.reduce((sum, e) => sum + 2 * (e.name.length + 1), start);
  check(entries.reduce((sum, e) => sum + e.buf.length + 15, end) <= limit);
  const bytes = Buffer.alloc(end);
  prefix.copy(bytes);
  bytes.writeUInt32LE(entries.length, 12);
  bytes.writeBigUInt64LE(BigInt(end), 40);
  let cursor = start;
  const files = entries.map(({ name, id }, i) => {
    const p = 64 + 36 * i;
    bytes[p] = 64;
    bytes.writeInt32LE(-1, p + 4);
    bytes.writeInt32LE(id, p + 28);
    bytes.writeUInt32LE(cursor, p + 32);
    cursor += bytes.write(name, cursor, 'utf16le') + 2;
    return { p, offset: end };
  });
  return pack({ header, bytes, files }, entries.map(e => e.buf));
}

// Character, object and equipment IDs may be referenced externally. Require
// stable identities and never renumber them to force conflicting additions in.
function merge(original, previous, incoming) {
  const base = read(original);
  const left = read(previous).entries, right = read(incoming).entries;
  const entries = new Map(left);
  const ids = new Map([...left].map(([key, e]) => [e.id, key]));
  let conflicts = 0;
  for (const [key, orig] of base.entries) {
    check(left.get(key)?.id === orig.id && right.get(key)?.id === orig.id);
  }
  for (const [key, next] of right) {
    const orig = base.entries.get(key), old = left.get(key);
    check((!old || old.id === next.id) && (!ids.has(next.id) || ids.get(next.id) === key));
    if (orig?.buf.equals(next.buf) || old?.buf.equals(next.buf)) continue;
    if (old && !orig?.buf.equals(old.buf)) conflicts++;
    entries.set(key, next);
  }
  // Preserve the exact compressed winner when no synthesis is needed.
  const matches = source => entries.size === source.size &&
    [...entries].every(([key, e]) => source.get(key)?.buf.equals(e.buf));
  const file = matches(right) ? incoming : matches(left) ? previous : encode(base, [...entries.values()]);
  return { file, conflicts, count: entries.size };
}

function register(context, t) {
  const overlay = require('./overlay');
  overlay(context, t, require('path').join('script', 'talk'),
    /[\\/]script[\\/]talk[\\/](m\d\d_\d\d_\d\d_\d\d\.talkesdbnd\.dcx)$/i, merge);
  overlay(context, t, 'chr', /[\\/]chr[\\/](c[0-9a-z_]+\.(?:chr|ani)bnd\.dcx)$/i, merge);
  overlay(context, t, 'parts', /[\\/]parts[\\/]([a-z0-9_]+\.partsbnd\.dcx)$/i, merge);
  overlay(context, t, 'obj', /[\\/]obj[\\/](o[a-z0-9_]+\.objbnd\.dcx)$/i, merge);
  overlay(context, t, require('path').join('param', 'drawparam'),
    /[\\/]param[\\/]drawparam[\\/]([a-z0-9_]+\.gparambnd\.dcx)$/i, merge);
}
module.exports = { read, encode, merge, register };
