'use strict';

const path = require('path');
const {split,isMarker,plan,invalid} = require('./installer');
const rootType = 'guitarheroworldtour-root';
const native = /\.(dll|asi|addon32|addon)$/i;
const loader = /^(dinput8|dsound|winmm|version|d3d9|dxgi|xinput1_3|wininet)\.dll$/i;
const skip = /^(?:__MACOSX|\.DS_Store|Thumbs\.db|desktop\.ini|\._.*|back[ _-]?ups?(?:[ _-].*)?|original files|source code|src|include|\.git)$/i;
const doc = /^(?:read[ _-]?me.*|license.*|third.party.licenses.*|.*\.(?:md|pdf|nfo|url|bak|old|cpp|h|cmake|lib|pdb))$/i;
const unsafe = /\.(exe|com|bat|cmd|ps1|scr|reg|vbs|js|jse|jar|wsf|msi|lnk|sys|pif|hta|cpl|addon64)$/i;
const key = s => s.replace(/\\/g,'/').toLowerCase();
const targets = ['DATA/MODS','DATA/MODELS/WTDE/DRUMS','DATA/MODELS/WTDE/MIC','DATA/MUSIC','DATA/MOVIES/BIK','DATA/PAK'];
const variant = /^(?:(?:option|variant|version)[ _-]*[a-z0-9]+\b|(?:non[ -]?|no[ -]?|with[ -]?|without[ -]?)?vibrating\b|regular\b|standard\b)/i;

async function selectRows(files,ui) {
  let rows = [];
  for (const source of files) {
    if (/[\\/]$/.test(source)) continue;
    const parts = split(source);
    const name = parts.at(-1);
    if (parts.some(x => skip.test(x)) || doc.test(name)) continue;
    rows.push({source,parts,name,dir:parts.slice(0,-1).join('/'),full:parts.join('/')});
  }
  const groups = new Map(), optional = new Set();
  for (const r of rows) {
    for (let i=0;i<r.parts.length-1;i++) {
      const part = r.parts[i], base = r.parts.slice(0,i).join('/');
      if (/^(?:content|assets|reshade-shaders)$/i.test(part)) break;
      if (/^optional\b/i.test(part)) optional.add(r.parts.slice(0,i+1).join('/'));
      else if (variant.test(part) || /^(variants|versions|options)$/i.test(r.parts[i-1])) {
        if (!groups.has(base)) groups.set(base,new Set());
        groups.get(base).add(part);
      }
    }
  }
  for (const [base,set] of groups) {
    const prefix = base ? base+'/' : '';
    const options = [...set].filter(v => rows.some(r => r.full.startsWith(prefix+v+'/')));
    if (options.length<2) continue;
    const choice = await ui.choose('variant',base,options);
    if (!options.includes(choice)) throw invalid('No variant selected.');
    rows = rows.filter(r => !options.some(v => v!==choice && r.full.startsWith(prefix+v+'/')));
  }
  for (const folder of optional) {
    const inFolder = r => r.full.startsWith(folder+'/');
    if (rows.some(inFolder) && rows.some(r=>!inFolder(r)) && !await ui.confirm('optional',folder)) rows=rows.filter(r=>!inFolder(r));
  }
  return rows;
}

async function route(files,dir,ui) {
  const rows = await selectRows(files,ui);
  const output = [], regular = [], explicit = [], unknown = new Map();
  const markers = new Set(rows.filter(isMarker).map(r=>key(r.dir)));
  const hasPlugin = rows.some(r=>native.test(r.name));
  const add = (r,destination) => output.push({type:'copy',source:r.source,destination:path.normalize(destination)});
  const ambiguous = r => {
    if (!unknown.has(r.dir)) unknown.set(r.dir,[]);
    unknown.get(r.dir).push(r);
  };
  for (const r of rows) {
    const {parts,name,full} = r;
    if (unsafe.test(name) || /\.(zip|rar|7z)$/i.test(name)) throw invalid('Unsupported or nested file: {{path}}', full);
    if (/^(ghwtde|awl)\.dll$|^ghwtde\.ini$/i.test(name)) throw invalid('Protected GHWT:DE file: {{path}}', full);
    const data = parts.findIndex((v,i)=>/^data$/i.test(v) && /^(mods|models|movies|pak|music)$/i.test(parts[i+1]));
    const shade = parts.findIndex(v=>/^reshade-shaders$/i.test(v));
    const underMarker = parts.some((v,i)=>i>0 && markers.has(key(parts.slice(0,i).join('/'))));
    if (native.test(name)) {
      if (data>=0 || shade>=0) throw invalid('Unexpected plugin path: {{path}}', full);
      const sub = parts.findIndex(v=>/^(scripts|plugins)$/i.test(v));
      add(r,sub>=0 ? parts.slice(sub).join('/') : name);
    } else if (shade>=0) {
      add(r,parts.slice(shade).join('/'));
    } else if (data>=0 && /^mods$/i.test(parts[data+1])) {
      explicit.push(r.source);
    } else if (data>=0) {
      if (!/\.(xen|bik|skin|tex|pak|pab|fsb|dat|qb)$/i.test(name)) {
        if (/\.txt$/i.test(name)) continue;
        throw invalid('Unsupported DATA file: {{path}}', full);
      }
      add(r,parts.slice(data).join('/'));
    } else if (/^mods$/i.test(parts[0])) {
      explicit.push(r.source);
    } else if (isMarker(r) || underMarker || (markers.has('') && !/^reshade.*\.ini$/i.test(name))) {
      regular.push(r.source);
    } else if (/\.bik(\.xen)?$/i.test(name)) add(r,'DATA/MOVIES/BIK/'+name);
    else if (/\.((skin|tex)(\.xen)?)$/i.test(name) && /drum|cymbal|kickpedal/i.test(full)) add(r,targets[1]+'/'+name);
    else if (/\.(skin|tex)(\.xen)?$/i.test(name) && /(^|[^a-z])mic(rophone)?([^a-z]|$)/i.test(full)) add(r,targets[2]+'/'+name);
    else if (/\.(fsb|dat)(\.xen)?$/i.test(name)) add(r,'DATA/MUSIC/'+name);
    else if (/\.(pak|pab)(\.xen)?$/i.test(name) && /^(?:z_in_game|gems_|hud_|qb\.)/i.test(name)) add(r,'DATA/PAK/'+name);
    else if (/\.(ini|cfg|toml|json|xml)$/i.test(name)) {
      const sub = parts.findIndex(v=>/^(scripts|plugins)$/i.test(v));
      if (!hasPlugin && !/reshade|preset/i.test(full) && !await ui.confirm('preset',full)) throw invalid('Unknown configuration: {{path}}', full);
      add(r,sub>=0 ? parts.slice(sub).join('/') : name);
    } else if (/\.(fx|fxh)$/i.test(name)) add(r,'reshade-shaders/Shaders/'+name);
    else if (/\.(xen|skin|tex|qb|pak|pab)$/i.test(name)) ambiguous(r);
    else if (/\.(ogg|wav|mp3|mid|chart|png|jpg|dds|bmp|txt|gif|webp|tga|bin)$/i.test(name)) {
      if (markers.size && !/\.txt$/i.test(name)) regular.push(r.source);
    } else throw invalid('Unrecognized file: {{path}}', full);
  }
  for (const [folder,items] of unknown) {
    const dest = await ui.choose('destination',folder+' / '+items[0].name,targets);
    if (!targets.includes(dest)) throw invalid('No destination selected.');
    for (const item of items) {
      if (dest===targets[0]) regular.push(item.source);
      else add(item,dest+'/'+item.name);
    }
  }
  for (const item of output.slice()) {
    if (!loader.test(item.destination) || !await ui.exists(item.destination)) continue;
    if (!await ui.confirm('replace',item.destination)) {
      output.splice(output.indexOf(item),1);
      ui.warn('kept',item.destination);
    }
  }
  const binaries = output.filter(i=>native.test(i.destination)).map(i=>i.destination);
  if (binaries.length && !await ui.confirm('native',binaries.join('\n'))) throw ui.cancel();
  if (binaries.some(n=>/\.asi$/i.test(n)) && !binaries.some(n=>/^dinput8\.dll$/i.test(n)) && !await ui.exists('dinput8.dll')) {
    ui.warn('asi','dinput8.dll');
  }
  if (output.some(i=>/reshade|preset|\.fxh?$/i.test(i.destination)) &&
      !binaries.some(n=>/^(d3d9|dxgi)\.dll$/i.test(n)) && !await ui.exists('d3d9.dll') && !await ui.exists('dxgi.dll')) ui.warn('shade','ReShade');
  const root = output.length>0;
  for (const batch of [explicit,regular]) {
    if (!batch.length) continue;
    for (const copy of await plan(batch,dir)) {
      if (root) copy.destination=path.join('DATA','MODS',copy.destination);
      output.push(copy);
    }
  }
  if (!output.length) throw invalid('No supported files selected.');
  const seen = new Set();
  for (const row of output) {
    const target=key(row.destination);
    split(target);
    if (seen.has(target)) throw invalid('Duplicate destination: {{path}}', target);
    seen.add(target);
    if (/(^|\/)highway\.ini$/.test(target)) ui.warn('highway','character.ini');
  }
  if (root) output.push({type:'setmodtype',value:rootType});
  return output;
}
module.exports={route,rootType};
