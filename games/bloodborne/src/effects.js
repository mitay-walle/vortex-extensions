'use strict';
const path = require('path');
const { read: readBinder, encode } = require('./binder');

const groups = ['fxr', 'tpf', 'flver', 'anibnd'];
function check(ok) {
  if (!ok) throw Error('Unsupported or ambiguous Bloodborne effects bundle');
}

function read(file) {
  const binder = readBinder(file);
  for (const [key, { id }] of binder.entries) {
    const group = groups.indexOf(path.win32.extname(key).slice(1));
    check(group >= 0 && Math.floor(id / 100000) === group);
  }
  return binder;
}

// Internal names identify the assets. New IDs are local to the binder and
// different authors often assign the same next number to unrelated effects.
function combine(base, previous, incoming) {
  const entries = new Map(previous);
  let conflicts = 0;
  for (const key of base.keys()) check(previous.has(key) && incoming.has(key));
  for (const [key, next] of incoming) {
    const orig = base.get(key), old = previous.get(key);
    if (orig?.buf.equals(next.buf) || old?.buf.equals(next.buf)) continue;
    if (old && !orig?.buf.equals(old.buf)) conflicts++;
    entries.set(key, old ? { ...old, buf: next.buf } : next);
  }
  const used = new Set(), cursors = groups.map((_, i) => i * 100000);
  const sorted = [...entries.keys()].sort();
  const result = [], pending = [];
  for (const key of sorted) {
    const entry = entries.get(key);
    const id = base.get(key)?.id ?? entry.id;
    if (base.has(key)) {
      used.add(id);
      result.push({ ...entry, id });
    } else pending.push(entry);
  }
  for (const entry of pending) {
    let id = entry.id;
    const group = Math.floor(id / 100000);
    if (used.has(id)) {
      while (used.has(cursors[group])) cursors[group]++;
      id = cursors[group]++;
      check(Math.floor(id / 100000) === group);
    }
    used.add(id);
    result.push({ ...entry, id });
  }
  return { result: result.sort((a, b) => a.id - b.id), conflicts };
}

function merge(original, previous, incoming) {
  const base = read(original);
  const { result, conflicts } = combine(base.entries, read(previous).entries, read(incoming).entries);
  return { file: encode(base, result), conflicts, count: result.length };
}

function register(context, t) {
  const pattern = /[\\/]sfx[\\/](frpg_sfxbnd_[a-z0-9_]+\.ffxbnd\.dcx)$/i;
  require('./overlay')(context, t, 'sfx', pattern, merge);
}
module.exports = { read, combine, encode, merge, register };
