'use strict';
const fs = require('fs/promises');
const path = require('path');
const { archive, pack } = require('./params');

function check(condition) {
  if (!condition) throw Error('Unsupported BBPort FMG layout');
}

// FMG v2 uses contiguous ID ranges and 64-bit offsets. Keep missing, null
// and empty strings distinct, including when two rows share a string.
function decode(buf) {
  check(buf.length >= 40 && buf[2] === 2 && buf[1] === 0);
  const groups = buf.readUInt32LE(12);
  const count = buf.readUInt32LE(16);
  const offsets = Number(buf.readBigUInt64LE(24));
  const body = offsets + count * 8;
  check(groups <= count && count <= 200000 && offsets >= 40 + groups * 16 && body <= buf.length);
  const rows = new Map(), strings = new Map([[0, null]]);
  let scanned = 0;
  for (let i = 0; i < groups; ++i) {
    const pos = 40 + i * 16;
    const index = buf.readUInt32LE(pos);
    const first = buf.readInt32LE(pos + 4), last = buf.readInt32LE(pos + 8);
    check(first <= last && index === rows.size && index + last - first < count);
    for (let id = first; id <= last; ++id) {
      const ptr = Number(buf.readBigUInt64LE(offsets + (index + id - first) * 8));
      if (!strings.has(ptr)) {
        check(ptr >= body && ptr % 2 === 0 && ptr + 2 <= buf.length);
        const end = buf.indexOf('\0', ptr, 'utf16le');
        check(end >= ptr && (scanned += end - ptr) <= 64 * 1024 * 1024);
        strings.set(ptr, buf.toString('utf16le', ptr, end));
      }
      rows.set(id, strings.get(ptr));
    }
  }
  check(rows.size === count);
  return rows;
}

function encode(rows) {
  const keys = [...rows.keys()].sort((a, b) => a - b);
  const groups = [], strings = new Map();
  let length = 0;
  for (const [i, id] of keys.entries()) {
    if (!i || keys[i-1] !== id - 1) groups.push([i, id, id]);
    else groups.at(-1)[2] = id;
    const text = rows.get(id);
    if (text !== null && !strings.has(text)) {
      strings.set(text, length);
      length += 2 * (text.length + 1);
    }
  }
  const offsets = 40 + groups.length * 16, body = offsets + keys.length * 8;
  check(body + length <= 64 * 1024 * 1024);
  const out = Buffer.alloc(body + length);
  out[2] = 2;
  out.writeUInt32LE(out.length, 4);
  out.writeUInt32LE(1, 8);
  out.writeUInt32LE(groups.length, 12);
  out.writeUInt32LE(keys.length, 16);
  out.writeUInt32LE(255, 20);
  out.writeBigUInt64LE(BigInt(offsets), 24);
  for (const [i, group] of groups.entries())
    group.forEach((value, j) => out.writeInt32LE(value, 40 + i * 16 + j * 4));
  for (const [text, start] of strings) out.write(text, body + start, 'utf16le');
  for (const [i, id] of keys.entries()) {
    const value = rows.get(id);
    if (value !== null) out.writeBigUInt64LE(BigInt(body + strings.get(value)), offsets + i * 8);
  }
  return out;
}

// Read PC-only strings from the installed port. Existing translated strings
// for those same IDs take priority, even on the first launch before caching.
function menuRows(text) {
  const groups = new Map([30, 78, 200, 201, 204].map((id) => [id, new Map()]));
  for (const line of text.split(/\r?\n/)) {
    if (!line.trim() || line.trimStart().startsWith('#')) continue;
    const [key, title, help] = line.split('\t');
    const id = Number(key);
    check(Number.isInteger(id) && id > 0 && id < 2147483648 && title !== undefined);
    const targets = id >= 14000332 && id <= 14000399 ? [30]
      : id >= 920000 && id <= 929999 ? [78, 204] : [200, 201];
    for (const target of targets) {
      const value = target === 201 ? help : title;
      groups.get(target).set(id, value ? value.replace(/\\n/g, '\n') : null);
    }
  }
  return groups;
}
function combine(base, current, incoming, extra, explicit) {
  const rows = new Map(current);
  let conflicts = 0, added = 0;
  for (const [id, value] of incoming) {
    if (base.get(id) === value && !explicit?.has(id)) continue;
    if (extra?.has(id) && extra.get(id) === value && rows.has(id)) continue;
    if (rows.has(id) && rows.get(id) !== base.get(id) && rows.get(id) !== value &&
        rows.get(id) !== extra?.get(id)) conflicts++;
    rows.set(id, value);
  }
  for (const [id, value] of extra || []) {
    if (rows.has(id)) continue;
    rows.set(id, value);
    added++;
  }
  return { rows, conflicts, added };
}

function merge(original, previous, incoming, menu, extra, spanishLabels = false) {
  if (!menu) extra = undefined;
  const count = menu ? 24 : 17;
  const base = archive(original, count);
  const index = (data) => new Map(archive(data, count).files.map((f) => [f.id, f.buf]));
  const before = previous && index(previous);
  const next = index(incoming);
  let conflicts = 0, added = 0;
  const tables = base.files.map(({ id, buf }) => {
    const old = before ? before.get(id) : buf;
    const mod = next.get(id);
    check(old && mod);
    const explicit = spanishLabels && menu && id === 200 ? new Set([115104, 115110]) : undefined;
    if (!explicit && !extra?.has(id) && mod.equals(buf)) return old;
    if (!extra?.has(id) && !before) return mod;
    const originalRows = decode(buf);
    const result = combine(originalRows, before ? decode(old) : originalRows, decode(mod), extra?.get(id), explicit);
    conflicts += result.conflicts;
    added += result.added;
    return encode(result.rows);
  });
  return { file: !previous && !added ? incoming : pack(base, tables), conflicts, added };
}

async function optional(file) {
  try {
    return await fs.readFile(file);
  } catch (e) {
    if (e.code !== 'ENOENT') throw e;
  }
}
function register(context, t) {
  registerMessages(context, t, '');
  registerMessages(context, t, 'bloodborne-bbport');
}
function registerMessages(context, t, type) {
  const { selectors, log } = require('vortex-api');
  // BBPort mounts named packages after pc-menu. Keep each package in
  // its own load-order slot while restoring missing PC Settings strings.
  const pattern = type
    ? /[\\/]mods[\\/]([^\\/]+)[\\/]dvdroot_ps4[\\/]msg[\\/]([a-z0-9_-]+)[\\/](menu)\.msgbnd\.dcx$/i
    : /[\\/]msg[\\/]([a-z0-9_-]+)[\\/](menu|item)\.msgbnd\.dcx$/i;
  context.registerMerge(
    (game) => game.id === 'bloodborne' ? { filter: (file) => pattern.test(file), baseFiles: () => [] } : undefined,
    async (input, folder) => {
      const match = input.match(pattern);
      const [language, name] = match.slice(-2);
      const relative = path.join('msg', language, name + '.msgbnd.dcx');
      const target = type ? path.join('mods', match[1], 'dvdroot_ps4', relative) : relative;
      const output = path.join(folder, target);
      const game = selectors.discoveryByGame(context.api.getState(), 'bloodborne').path;
      const menu = name.toLowerCase() === 'menu';
      const [original, previous, incoming, source] = await Promise.all([
        optional(path.join(game, 'dvdroot_ps4', relative)), optional(output), fs.readFile(input),
        menu && optional(path.resolve(game, '../bbport-windows/scripts/pc_menu_messages.tsv')),
      ]);
      await fs.mkdir(path.dirname(output), { recursive: true });
      let result;
      try {
        check(original);
        const state = context.api.getState();
        const spanishLabels = !type && menu && language.toLowerCase() === 'spaes' &&
          Object.values(state.persistent.mods.bloodborne || {}).some(mod =>
            mod.attributes?.bloodborneSpanishLabels === true && mod.installationPath &&
            path.relative(path.join(selectors.installPathForGame(state, 'bloodborne'), mod.installationPath), input)
              .toLowerCase() === relative.toLowerCase());
        result = merge(original, previous, incoming, menu, source && menuRows(source.toString('utf8')), spanishLabels);
      } catch (error) {
        log('warn', 'Bloodborne message layout unsupported', { input, error: error.message });
        context.api.sendNotification({
          id: 'bloodborne-message-layout', type: 'warning',
          message: t('Cannot merge {{path}}. The last file takes priority.', { path: relative }),
        });
        result = { file: incoming };
      }
      await fs.writeFile(output, result.file);
      log('info', 'Bloodborne messages', { relative: target, added: result.added, conflicts: result.conflicts });
    },
    type,
  );
}
module.exports = { decode, encode, combine, menuRows, merge, register };
