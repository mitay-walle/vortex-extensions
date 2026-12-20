'use strict';
const fs = require('fs');
const path = require('path');
const { archive, pack } = require('./params');
const { decode, encode, menuRows } = require('./messages');

// Only the audited BBPort layout of Americas Language Pack 1.3. Never
// execute the archive's scripts or read installation paths from them.
const digest = '855960bd2b09ca12c058348069d2cd1d1ced18baf2ae28a9b5641b584c412e27';
function translations(text) {
  const block = text.split('$script:PortTranslations = @(')[1]?.split(/\r?\n\)/)[0];
  const pairs = new Map();
  for (const line of (block || '').split(/\r?\n/)) {
    if (!line.trim() || line.trim().startsWith('#')) continue;
    const match = /^\s*@\('((?:[^']|'')*)',\s*'((?:[^']|'')*)'\),?\s*$/.exec(line) ||
      /^\s*@\("([^"]*)",\s*"([^"]*)"\),?\s*$/.exec(line);
    if (!match) throw Error('Invalid translation row');
    const literal = s => s.replace(/''/g, "'").replace(/\x60n/g, '\n');
    pairs.set(literal(match[1]), literal(match[2]));
  }
  return pairs;
}

function apply(id, rows, extra, pairs) {
  for (const [key, value] of extra || []) {
    if (rows.has(key)) continue;
    rows.set(key, [200, 201, 204].includes(id) && pairs.has(value) ? pairs.get(value) : value);
  }
  if (id === 200) {
    if (rows.get(115110) === 'Pulir') rows.set(115110, 'Polaco');
    if (rows.get(115104) === 'German') rows.set(115104, 'Alemán');
    if (!rows.get(115106)) throw Error('Missing language label');
    rows.set(115105, rows.get(115106));
    if (rows.has(119105) && !rows.has(119106)) rows.set(119106, 'FSR 4.1.2');
    if (rows.has(119143) && !rows.has(119144)) rows.set(119144, 'AMD ML 4.0.2');
  }
  return rows;
}

function install(list, dir, game, t) {
  const scripts = list.filter(f => /^Americas_Language_Pack\.ps1$/i.test(f.leaf));
  if (!scripts.length) return;
  try {
    if (scripts.length !== 1 || list.some(f => !/\.(txt|bat|ps1)$/i.test(f.leaf))) throw Error();
    const file = path.join(dir, scripts[0].name);
    if (fs.statSync(file).size !== 72435) throw Error();
    const source = fs.readFileSync(file);
    if (require('crypto').createHash('sha256').update(source).digest('hex') !== digest) throw Error();
    const pairs = translations(source.toString('utf8'));
    const root = path.join(game, 'dvdroot_ps4');
    const text = path.join(root, 'msg', 'spaar');
    const base = archive(fs.readFileSync(path.join(text, 'menu.msgbnd.dcx')), 24);
    const extra = menuRows(fs.readFileSync(path.resolve(game, '../bbport-windows/scripts/pc_menu_messages.tsv'), 'utf8'));
    const buffers = base.files.map(({ id, buf }) => extra.has(id)
      ? encode(apply(id, decode(buf), extra.get(id), pairs)) : buf);
    const items = fs.readFileSync(path.join(text, 'item.msgbnd.dcx'));
    archive(items, 17);
    const make = (folder, leaf, data) => ({ type: 'generatefile', destination: path.join(folder, 'spaes', leaf), data });
    const instructions = [make('msg', 'menu.msgbnd.dcx', pack(base, buffers)), make('msg', 'item.msgbnd.dcx', items)];
    const font = path.join(root, 'menu', 'spaar', 'font.gfx');
    if (fs.existsSync(font)) instructions.push(make('menu', 'font.gfx', fs.readFileSync(font)));
    // Two deliberate corrections match Spain's vanilla values. Mark them
    // as explicit edits for Vortex when another swap supplies the typos.
    instructions.push({ type: 'attribute', key: 'bloodborneSpanishLabels', value: true });
    return { instructions };
  } catch {
    throw Error(t('Americas Language Pack requires version 1.3, the original Latin American Spanish game files and BBPort PC menu data.'));
  }
}
module.exports = { install, translations, apply };
