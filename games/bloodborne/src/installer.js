'use strict';
const path = require('path');
const roots = new Set(('action chr event facegen font map menu movie msg mtd obj other param paramdef parts remo script sfx shader sound').split(' '));
const loose = [
  [/\.partsbnd\.dcx$/i, 'parts'],
  [/\.(chr|ani|beh)bnd\.dcx$/i, 'chr'],
  [/\.mtdbnd\.dcx$/i, 'mtd'],
  [/\.ffxbnd\.dcx$/i, 'sfx'],
  [/\.parambnd\.dcx$/i, 'param/gameparam'],
  [/\.gparambnd\.dcx$/i, 'param/drawparam'],
  [/^c0000\.hks$/i, 'action/script'],
  [/^common\.tpf\.dcx$/i, 'menu'],
  [/\.(fsb|fev)$/i, 'sound'],
];
function route(source) {
  if (/[\\/]$/.test(source)) return;
  const parts = source.split(/[\\/]/);
  if (parts.some(p => !p || /[:<>|"*?]|[. ]$/.test(p))) throw Error('Unsafe path: ' + source);
  if (parts.some(p => /^(backup[s]?|original[s]?|vanilla|optional cheats|_src|_data|__MACOSX)$/i.test(p))) return;
  const file = parts.at(-1);
  if (!/\.(dcx|fsb|fev|hks|bhd|bdt|tpfbdt|tpfbhd|hkxbdt|hkxbhd|patch|bik|usm|wem|bnk|lua|luabnd|tpf|gfx|flver|emevd|msb)$/i.test(file)) return;
  const lower = parts.map(p => p.toLowerCase());
  let start = lower.indexOf('dvdroot_ps4');
  if (start < 0) start = lower.findIndex(p => roots.has(p));
  let dest;
  if (start >= 0) {
    dest = parts.slice(start + Number(lower[start] === 'dvdroot_ps4'));
  } else {
    start = lower.findIndex(p => /^m\d\d(_\d\d){3}$/.test(p));
    if (start >= 0) dest = ['map', ...parts.slice(start)];
    else {
      const match = loose.find(([pattern]) => pattern.test(file));
      if (!match) return;
      start = parts.length - 1;
      dest = [...match[1].split('/'), file];
    }
  }
  if (dest.length < 2 || !roots.has(dest[0].toLowerCase())) throw Error('Unknown Bloodborne data path: ' + source);
  dest[0] = dest[0].toLowerCase();
  return {source, destination:path.join(...dest), group:parts.slice(0,start).join('/')};
}
async function install(files, choose) {
  const rows = files.map(route).filter(Boolean);
  if (!rows.length) throw Error('No Bloodborne game data. Extract utilities, launchers, patchers and ReShade separately outside the game folder.');
  const groups = new Map();
  const variants = new Set();
  for (const row of rows) {
    const key = row.destination.toLowerCase();
    const previous = groups.get(key);
    if (previous !== undefined) {
      if (previous === row.group) throw Error('Duplicate file: ' + key);
      variants.add(previous);
      variants.add(row.group);
    }
    groups.set(key, row.group);
  }
  let selected;
  if (variants.size) {
    if (!choose) throw Error('Select one version interactively or repack one option.');
    selected = await choose([...variants]);
    if (!variants.has(selected)) throw Error('No version selected.');
  }
  const instructions = rows.filter(r => !variants.has(r.group) || r.group === selected)
    .map(({source,destination}) => ({type:'copy',source,destination}));
  return {instructions};
}
module.exports = {install,route};
