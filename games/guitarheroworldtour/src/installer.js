'use strict';

const path = require('path');
const fs = require('fs').promises;
const crypto = require('crypto');

const marker = /^(character|instrument|song|highway|category|menumusic|venue|mod|songcategory|theme|intro|setlist)\.ini$/i;
const blocked = /\.(exe|com|dll|asi|msi|ps1|cmd|bat|lnk|vbs|scr|reg|url|hta|sys|jar|wsf|js|jse|cpl|pif)$/i;
const reserved = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(\.|$)/i;
const assets = /^(content|assets|music|songs|models|textures|scripts|audio|images)$/i;

function invalid(key, path) {
  return Object.assign(Error(key.replace('{{path}}', () => path)), { key, path });
}

function split(source) {
  const name = source.replace(/\\/g, '/');
  const parts = name.split('/');
  if (parts.at(-1) === '') parts.pop();
  if (!parts.length || parts.some(p => !p || /[<>:"|?*\x00-\x1f]|[. ]$/.test(p) || reserved.test(p))) {
    throw invalid('Invalid archive path: {{path}}', source);
  }
  return parts;
}

function readLayout(files) {
  const result = [];
  for (const source of files) {
    if (/[\\/]$/.test(source)) continue;
    const parts = split(source);
    if (parts.some(p => /^(__MACOSX|\.DS_Store|Thumbs\.db|desktop\.ini|\._.*)$/i.test(p))) continue;
    const name = parts.at(-1);
    if (blocked.test(name)) {
      if (/\.url$/i.test(name)) continue;
      throw invalid('This archive includes a program or system file: {{path}}', source);
    }
    const idx = parts.findIndex((p,i) => /^mods$/i.test(p) && (i === 0 || /^data$/i.test(parts[i-1])));
    result.push({source, parts, name, idx});
  }
  const explicit = result.some(f => f.idx >= 0);
  const items = explicit ? result.filter(f => f.idx >= 0) : result;
  for (const f of items) {
    f.rel = f.parts.slice(f.idx + 1);
    if (!f.rel.length) throw invalid('Empty mod path.');
  }
  return {items, explicit};
}

function isMarker(f) {
  return marker.test(f.name) || /^(notes\.(chart|mid)|song\.chart)$/i.test(f.name);
}

async function looseFolder(items, dir) {
  const roots = items.filter(f => f.rel.length === 1);
  const qb = roots.filter(f => /\.qb(\.xen)?$/i.test(f.name));
  if (roots.some(f => /^mod\.ini$/i.test(f.name)) && qb.length) {
    if (qb.length !== 1) throw invalid('Keep each script mod in its original named folder.');
    return qb[0].name.replace(/\.qb(\.xen)?$/i,'');
  }
  const seed = roots.find(f => marker.test(f.name)) || roots.find(isMarker) || items[0];
  const hash = crypto.createHash('sha256');
  hash.update(items.map(f => f.rel.join('/').toLowerCase()).sort().join('\n'));
  const file = path.join(dir, ...seed.parts);
  const stat = await fs.lstat(file);
  if (!stat.isFile() || stat.isSymbolicLink()) throw invalid('Expected a regular file: {{path}}', seed.source);
  const h = await fs.open(file, 'r');
  try {
    const data = Buffer.alloc(65536);
    const {bytesRead} = await h.read(data, 0, data.length, 0);
    hash.update(data.subarray(0,bytesRead));
  } finally { await h.close(); }
  return 'WT_' + hash.digest('hex').slice(0,12);
}

async function plan(files, dir) {
  const {items, explicit} = readLayout(files);
  const markers = items.filter(isMarker);
  if (items.some(f => /\.(zip|rar|7z)$/i.test(f.name))) throw invalid('Extract nested archives before installing.');
  if (items.some(f => /^qb\.pa[kb]\.xen$/i.test(f.name))) throw invalid('Base game QB replacement is not supported.');
  if (!items.length || (!markers.length && !items.some(f => /\.(xen|qb)$/i.test(f.name)))) {
    throw invalid('No GHWT:DE content found. Extract nested mod archives first.');
  }
  const payload = items.filter(f => !/^(readme.*|license.*|.*\.(md|pdf|nfo))$/i.test(f.name));
  let cut = 0;
  if (!explicit && markers.length) {
    while (markers.every(f => f.rel.length > cut + 2) &&
           payload.every(f => f.rel.length > cut + 1 && f.rel[cut].toLowerCase() === markers[0].rel[cut].toLowerCase())) cut++;
  }
  const selected = items.filter(f => !cut || f.rel.slice(0,cut).join('/').toLowerCase() === markers[0].rel.slice(0,cut).join('/').toLowerCase());
  for (const f of selected) f.rel = f.rel.slice(cut);
  const flat = markers.some(f => f.rel.length === 1) ||
    (!markers.length && payload.some(f => f.rel.length === 1 || assets.test(f.rel[0])));
  for (const f of markers) {
    if (!/^mod\.ini$/i.test(f.name) || f.rel.length < 2) continue;
    const parent = f.rel.slice(0,-1).join('/').toLowerCase();
    const scripts = selected.filter(s => /\.qb(\.xen)?$/i.test(s.name) &&
      s.rel.slice(0,-1).join('/').toLowerCase() === parent);
    if (scripts.length && !scripts.some(s => s.name.replace(/\.qb(\.xen)?$/i,'').toLowerCase() === f.rel.at(-2).toLowerCase())) {
      throw invalid('Script folder must match the .qb filename: {{path}}', parent);
    }
  }
  const prefix = flat ? await looseFolder(selected,dir) : '';
  const seen = new Set();
  const instructions = [];
  for (const f of selected) {
    const parts = prefix ? [prefix,...f.rel] : f.rel;
    if (parts.length === 1 && !isMarker(f)) continue;
    if (!parts[0] || reserved.test(parts[0]) || /[. ]$/.test(parts[0])) throw invalid('Invalid mod folder.');
    const destination = path.join(...parts);
    const key = destination.toLowerCase();
    if (seen.has(key)) throw invalid('Two files target the same path: {{path}}', destination);
    seen.add(key);
    instructions.push({type:'copy',source:f.source,destination});
  }
  if (!instructions.length) throw invalid('No deployable content.');
  return instructions;
}

module.exports = {plan,split,isMarker,invalid};
