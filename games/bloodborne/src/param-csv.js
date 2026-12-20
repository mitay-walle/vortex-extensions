'use strict';
const fs = require('fs');
const path = require('path');
const params = require('./params');

function check(ok) {
  if (!ok) throw Error('Invalid parameter CSV');
}

function columns(buf, width) {
  const name = buf.toString('latin1', 12, 44).split('\0')[0].trim();
  const tokens = require('./param-columns')[name].split(' ');
  const ranges = require('./fields').layout(buf, width);
  const fields = new Map();
  let index = 0;
  for (let i = 0; i < tokens.length; i += 2) {
    const type = tokens[i];
    const [, key, bits, count] = /^([^\[:]+)(?::(\d+)|\[(\d+)\])?$/.exec(tokens[i + 1]);
    // PARAMDEF packs flags and implicitly aligns the following scalar or byte array.
    if (!bits && ranges[index][0][1] !== 255) index++;
    const range = ranges[index++];
    const size = Number(bits || (type === 'd' ? 8 * Number(count || 1) : type.slice(1)));
    check(range.reduce((n, [, mask]) => n + mask.toString(2).replace(/0/g, '').length, 0) === size);
    check(!fields.has(key));
    fields.set(key, { type, size, range, count: Number(count || 1) });
  }
  check(index === ranges.length || (index === ranges.length - 1 && ranges[index][0][1] !== 255));
  return fields;
}

function write(data, field, value) {
  const { type, size, range, count } = field;
  const offset = range[0][0];
  if (type === 'd') {
    // Reserved bytes are never imported, including padding shared with flags.
    check(value === '0' || (/^\[0(?:\|0)*\]$/.test(value) && value.split('|').length === count));
    return;
  }
  const n = Number(value);
  if (type === 'f32') {
    check(/^[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i.test(value) && Number.isFinite(Math.fround(n)));
    data.writeFloatLE(n, offset);
    return;
  }
  const min = type[0] === 's' ? -(2 ** (size - 1)) : 0;
  check(/^-?\d+$/.test(value) && Number.isInteger(n) && n >= min && n < min + 2 ** size);
  let v = n;
  for (const [at, mask] of range) {
    const unit = mask & -mask;
    data[at] = (data[at] & ~mask) | ((v * unit) & mask);
    v = Math.floor(v / (1 + mask / unit));
  }
}

function cells(line) {
  check(line.length < 65536);
  const parts = [];
  const token = /(?:"((?:[^"]|"")*)"|([^",]*))(,|$)/y;
  for (;;) {
    const m = token.exec(line);
    check(m && parts.length < 512);
    parts.push((m[1] ?? m[2]).replace(/""/g, '"').trim());
    if (!m[3]) return parts;
  }
}

function apply(buf, text) {
  const { map, width } = params.rows(buf);
  const fields = columns(buf, width);
  // Only repair the exact exports verified against their authors' binary bundles.
  const digest = require('crypto').createHash('sha256').update(text).digest('hex');
  if (digest === '3a3354c821b2df8982056f378760405b885615b0d4f591c9fced2c62cb15f5a8') {
    check(buf.toString('latin1', 12, 24) === 'ATK_PARAM_ST');
    text = ['ID', 'Name', ...fields.keys()].join(',') + '\n' + text;
  }
  if (digest === 'be58935ea5d47bc8caa2860ca37c9c820694aaa21ec10f2207c2cd4b39e3a9b4')
    text = text.replace('ID,value640000', 'ID,value\n640000');
  const lines = text.replace(/^\uFEFF/, '').trimEnd().split(/\r?\n/, 65537);
  const header = cells(lines.shift());
  if (header.at(-1) === '') header.pop();
  check(lines.length > 0 && lines.length <= 65535 && header[0] === 'ID');
  const start = header[1] === 'Name' ? 2 : 1;
  const selected = header.slice(start).map(name => fields.get(name));
  check(selected.length && selected.every(Boolean) && new Set(selected).size === selected.length);
  const seen = new Set();
  let added = false;
  for (const line of lines) {
    const values = cells(line);
    if (values.length === header.length + 1 && values.at(-1) === '') values.pop();
    check(values.length === header.length && /^-?\d+$/.test(values[0]));
    const id = Number(values[0]);
    check(id >= -2147483648 && id <= 2147483647 && !seen.has(id) && !map.has(id + '/1'));
    seen.add(id);
    const key = id + '/0';
    let row = map.get(key);
    if (!row) {
      check(selected.length === fields.size && map.size < 65535 && (map.size + 1) * width < 64000000);
      const pointer = Buffer.alloc(8);
      pointer.writeInt32LE(id);
      row = { buf: pointer, p: 0, name: 0, data: Buffer.alloc(width) };
      map.set(key, row);
      added = true;
    }
    selected.forEach((field, i) => write(row.data, field, values[start + i]));
  }
  if (!added) return buf;
  const sorted = [...map].sort((a, b) => a[1].buf.readInt32LE(a[1].p) - b[1].buf.readInt32LE(b[1].p));
  return params.encode(buf, new Map(sorted), width);
}

function install(list, dir, game, t) {
  const files = list.filter(f => /\.csv$/i.test(f.leaf));
  if (!files.length || !dir || !game || list.some(f => !/\.(csv|txt|md|png|jpe?g|url)$/i.test(f.leaf))) return;
  let current = files[0];
  try {
    const base = params.archive(fs.readFileSync(path.join(game, 'dvdroot_ps4', params.relative)));
    const tables = base.files.map(({ buf }) => buf);
    const names = base.files.map(({ p }) => {
      const offset = base.bytes.readUInt32LE(p + 32);
      const name = base.bytes.toString('utf16le', offset, offset + 1024).split('\0')[0];
      return path.win32.basename(name, '.param').toLowerCase() + '.csv';
    });
    const used = new Set();
    let remaining = 32 * 1024 * 1024;
    check(files.length <= tables.length);
    for (current of files) {
      const leaf = current.leaf.toLowerCase();
      const index = names.indexOf(leaf.replace(/^normal grinding /, ''));
      check(index >= 0 && !used.has(index));
      used.add(index);
      const file = path.join(dir, current.name);
      remaining -= fs.statSync(file).size;
      check(remaining >= 0);
      tables[index] = apply(tables[index], fs.readFileSync(file, 'utf8'));
    }
    return { instructions: [{ type: 'generatefile', destination: params.relative, data: params.pack(base, tables) }] };
  } catch {
    throw Error(t('Cannot import {{path}}. Use a 1.09 parameter CSV with unique IDs and matching column names.', {
      path: current?.name || files[0].name,
    }));
  }
}
module.exports = { apply, columns, install, write };
