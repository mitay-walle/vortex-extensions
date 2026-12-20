'use strict';
const fs = require('fs/promises');
const path = require('path');
const zlib = require('zlib');
const relative = path.join('param', 'gameparam', 'gameparam.parambnd.dcx');
function check(ok) {
  if (!ok) throw Error('Unsupported BBPort 1.09 PARAM layout');
}
function u64(buf, at) {
  return Number(buf.readBigUInt64LE(at));
}
function archive(file, expected = 65, limit = 64 * 1024 * 1024) {
  const at = file.indexOf('DCA\0', 44) + 8;
  check(
    file.toString('latin1', 0, 4) === 'DCX\0' &&
      file.toString('latin1', 40, 44) === 'DFLT' &&
      at >= 68 &&
      at <= 256,
  );
  const bytes = zlib.inflateSync(file.subarray(at), { maxOutputLength: limit });
  const count = bytes.readUInt32LE(12);
  check(
    bytes.length === file.readUInt32BE(28) &&
      bytes.toString('latin1', 0, 4) === 'BND4' &&
      (expected === null ? count > 0 && count <= 16384 : count === expected) &&
      u64(bytes, 32) === 36 &&
      bytes[48] === 1,
  );
  const files = [];
  for (let i = 0; i < count; i++) {
    const p = 64 + i * 36,
      size = u64(bytes, p + 8),
      offset = bytes.readUInt32LE(p + 24);
    check(size === u64(bytes, p + 16) && offset + size <= bytes.length && offset >= 64 + count * 36);
    const id = bytes.readInt32LE(p + 28);
    files.push({ id, p, offset, buf: bytes.subarray(offset, offset + size) });
  }
  return { header: file.subarray(0, at), bytes, files };
}
function pack(base, tables) {
  const parts = [Buffer.from(base.bytes.subarray(0, Math.min(...base.files.map((x) => x.offset))))];
  let size = parts[0].length;
  for (const [i, { p }] of base.files.entries()) {
    const pad = (16 - (size % 16)) % 16,
      buf = tables[i];
    parts.push(Buffer.alloc(pad), buf);
    parts[0].writeBigUInt64LE(BigInt(buf.length), p + 8);
    parts[0].writeBigUInt64LE(BigInt(buf.length), p + 16);
    parts[0].writeUInt32LE(size + pad, p + 24);
    size += pad + buf.length;
  }
  const header = Buffer.from(base.header);
  const compressed = zlib.deflateSync(Buffer.concat(parts), { level: 6 });
  header.writeUInt32BE(size, 28);
  header.writeUInt32BE(compressed.length, 32);
  return Buffer.concat([header, compressed]);
}
// PARAM 64-bit row pointers. BB uses duplicate IDs in several vanilla tables.
function rows(buf) {
  const count = buf.readUInt16LE(10),
    end = buf.readUInt32LE(0),
    start = 64 + count * 24;
  const width = (end - start) / count;
  check(
    count > 0 &&
      [6, 7].includes(buf[46]) &&
      buf[44] === 0 &&
      buf[45] === 4 &&
      u64(buf, 48) === start &&
      end <= buf.length &&
      Number.isInteger(width) &&
      width > 0,
  );
  const map = new Map(),
    occurrences = new Map();
  for (let i = 0; i < count; i++) {
    const p = 64 + i * 24,
      id = buf.readInt32LE(p),
      offset = u64(buf, p + 8),
      name = u64(buf, p + 16);
    check(offset === start + i * width && (!name || (name >= end && name < buf.length)));
    const nth = occurrences.get(id) || 0;
    occurrences.set(id, nth + 1);
    map.set(id + '/' + nth, { buf, p, name, data: buf.subarray(offset, offset + width) });
  }
  return { map, width };
}
function encode(template, map, width) {
  const start = 64 + map.size * 24,
    end = start + width * map.size;
  check(map.size > 0 && map.size <= 65535 && end < 64 * 1024 * 1024);
  const out = Buffer.alloc(end);
  template.copy(out, 0, 0, 64);
  out.writeUInt32LE(end, 0);
  out.writeUInt16LE(map.size, 10);
  out.writeBigUInt64LE(BigInt(start), 48);
  const names = [];
  let i = 0,
    cursor = end;
  for (const { buf, p, name, data } of map.values()) {
    const index = 64 + i * 24;
    buf.copy(out, index, p, p + 8);
    out.writeBigUInt64LE(BigInt(start + i * width), index + 8);
    data.copy(out, start + i * width);
    if (name) {
      const step = buf[46] === 7 ? 2 : 1;
      let j = name;
      while (j < buf.length && (buf[j] || (step === 2 && buf[j + 1]))) j += step;
      check(j + step <= buf.length && cursor + j + step - name <= 64 * 1024 * 1024);
      names.push(buf.subarray(name, j + step));
      out.writeBigUInt64LE(BigInt(cursor), index + 16);
      cursor += j + step - name;
    }
    i++;
  }
  return Buffer.concat([out, ...names]);
}
function mergeTable(base, left, right, stats) {
  for (const b of [left, right]) check(b.subarray(12, 48).equals(base.subarray(12, 48)));
  const vanilla = rows(base),
    previous = rows(left),
    next = rows(right);
  check(vanilla.width === previous.width && previous.width === next.width);
  const fields = require('./fields');
  const layout = fields.layout(base, vanilla.width);
  const result = new Map(previous.map);
  const same = (a, b) => a === b || !!(a && b && a.data.equals(b.data));
  let changed = false;
  for (const key of new Set([...vanilla.map.keys(), ...next.map.keys()])) {
    const original = vanilla.map.get(key),
      a = previous.map.get(key),
      b = next.map.get(key);
    if (same(original, b) || same(a, b)) continue;
    if (layout && original && a && b && !same(original, a)) {
      result.set(key, { ...b, data: fields.combine(layout, original.data, a.data, b.data, stats) });
    } else {
      // Structural edits and unknown definitions retain whole-row priority.
      if (!same(original, a)) stats.conflicts++;
      if (b) result.set(key, b);
      else result.delete(key);
    }
    changed = true;
    stats.applied++;
  }
  return changed ? encode(base, result, vanilla.width) : left;
}
function merge(original, previous, incoming) {
  if (original.equals(previous)) return { file: incoming, first: true };
  const base = archive(original),
    a = archive(previous),
    b = archive(incoming);
  const stats = { applied: 0, conflicts: 0 };
  const tables = base.files.map(({ buf, id }, i) => {
    check(id === a.files[i].id && id === b.files[i].id);
    return mergeTable(buf, a.files[i].buf, b.files[i].buf, stats);
  });
  return { file: pack(base, tables), ...stats };
}
function register(context, t) {
  const { selectors, log } = require('vortex-api');
  const source = (game) => path.join(game, 'dvdroot_ps4', relative);
  context.registerMerge(
    (game, discovery) =>
      game.id !== 'bloodborne' || !discovery?.path
        ? undefined
        : {
            filter: (name) => name.toLowerCase().endsWith(path.sep + relative),
            baseFiles: () => [{ in: source(discovery.path), out: relative }],
          },
    async (input, folder) => {
      const output = path.join(folder, relative);
      const game = selectors.discoveryByGame(context.api.getState(), 'bloodborne');
      const [base, prev, next] = await Promise.all(
        [source(game.path), output, input].map((f) => fs.readFile(f)),
      );
      let result;
      try {
        result = merge(base, prev, next);
      } catch (e) {
        log('error', 'Bloodborne parameter merge failed', { input, error: e.message });
        throw Error(
          t('Cannot merge parameters in {{path}}. Enable one compatible 1.09 version.', { path: input }),
        );
      }
      const tmp = output + '.' + require('crypto').randomUUID() + '.tmp';
      try {
        await fs.writeFile(tmp, result.file, { flag: 'wx' });
        await fs.rename(tmp, output);
      } finally {
        await fs.rm(tmp, { force: true });
      }
      if (!result.first) {
        log('info', 'Bloodborne PARAM rows', { input, applied: result.applied, conflicts: result.conflicts });
        if (result.conflicts)
          context.api.sendNotification({
            id: 'bloodborne-params',
            type: 'info',
            message: t(
              'Parameter conflicts ({{count}}). The later mod wins overlapping fields and structural edits.',
              {
                count: result.conflicts,
              },
            ),
          });
      }
    },
    '',
  );
}
module.exports = { register, archive, pack, rows, encode, merge, mergeTable, relative };
