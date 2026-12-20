'use strict';
const path = require('path');
const dataPaths = require('./data-paths');
const fallback = (key, values) => key.replace('{{path}}', () => values?.path);
const backup = /^(?:z?backups?|.+[ _-]backups?|originals?|vanilla|optional cheats|_src|_data|__MACOSX)$/i;
const unpacked = /-(?:[a-z0-9]+bnd|tpf)-dcx(?:-wanibnd)?$/i;
const roots = new Set(
  'action chr event facegen font map menu movie msg mtd obj other param paramdef parts remo script sfx shader sound'.split(
    ' ',
  ),
);
const loose = [
  [/^sprj_(advertise|opening|staffroll(?:_dlc)?)\.mp4$/i, 'movie'],
  [/^(event|state|variable)nameid\.txt$/i, 'action'],
  [/^sprj_.*\.(itl|mch|mix|rpc)$/i, 'sound'],
  [/^(mapviewlist(?:_fordungeon)?\.loadlistlist|worldmsblist\.worldloadlistlist)$/i, 'map'],
  [/^e\d+_\d+\.entryfilelist$/i, 'map/entryfilelist'],
  [/^(icon01\.png|ingamestay\.loadlist)$/i, 'other'],
  [/\.objbnd\.dcx$/i, 'obj'],
  [/\.remobnd\.dcx$/i, 'remo'],
  [/\.luabnd\.dcx$/i, 'script'],
  [/\.shaderbnd\.dcx$/i, 'shader'],
  [/\.fgbnd\.dcx$/i, 'facegen'],
  [/\.paramdefbnd\.dcx$/i, 'paramdef'],
  [/\.msb\.dcx$/i, 'map/mapstudio'],
  [/(_drawparam\.parambnd|\.gparam)\.dcx$/i, 'param/drawparam'],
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
function route(source, t = fallback, names) {
  if (/[\\/]$/.test(source)) return;
  const parts = source.split(/[\\/]/);
  if (parts.some((p) => !p || /[:<>|"*?]|[. ]$/.test(p)))
    throw Error(t('Unsafe path {{path}}', { path: source }));
  if (parts.slice(0, -1).some(p => backup.test(p) || unpacked.test(p)))
    return;
  const file = parts.at(-1);
  const lower = parts.map((p) => p.toLowerCase());
  const adhoc = lower.indexOf('adhoc');
  if (adhoc >= 0) {
    const sub = lower.slice(adhoc + 1).join('/');
    if (!/^(?:yebis2paramfile\.filterparam|(?:gui|font)shader\/[^/]+\.[pv]po|font\/[^/]+\.(?:ccm|tpf)|shader\/[^/]+\.shaderbnd)$/.test(sub)) return;
    const start = lower[adhoc - 1] === 'dvdroot_ps4' ? adhoc - 1 : adhoc;
    return { source, destination: path.join('adhoc', ...parts.slice(adhoc + 1)), group: parts.slice(0, start).join('/') };
  }
  const known = loose.find(([pattern]) => pattern.test(file));
  const mapResource = /\.(arealoadlist|filterparam|dds)$/i.test(file);
  if (
    !known && !mapResource &&
    !/\.(dcx|fsb|fev|hks|bhd|bdt|tpfbdt|tpfbhd|hkxbdt|hkxbhd|patch|bik|usm|wem|bnk|lua|luabnd|tpf|gfx|flver|emevd|msb)$/i.test(
      file,
    )
  )
    return;
  if (lower.at(-3) === 'param' && lower.at(-2) === 'drawparams' && known?.[1] === 'param/drawparam')
    return { source, destination: path.join('param', 'drawparam', file), group: parts.slice(0, -3).join('/') };
  // One Performance Drawparams variant reverses these directories.
  // Keep the entire folder in the same choice, including the template.
  if (lower.at(-3) === 'drawparam' && lower.at(-2) === 'param' && /\.gparam(?:bnd)?\.dcx$/i.test(file))
    return { source, destination: path.join('param', 'drawparam', file), group: parts.slice(0, -3).join('/') };
  let start = lower.indexOf('dvdroot_ps4');
  if (start < 0) start = lower.findIndex((p) => roots.has(p));
  const root = start + Number(lower[start] === 'dvdroot_ps4');
  if (start < 0 || root >= parts.length - 2) {
    const shallow = root === parts.length - 2 && root >= 0;
    const found = dataPaths.lookup(parts, names, shallow ? lower[root] : undefined);
    if (found) {
      if (found.directories.length > 1) return { source, ...found };
      return { source, destination: path.join(found.directories[0], file), group: found.group };
    }
    if (root === parts.length - 1) start = -1;
  }
  let dest;
  if (start >= 0) {
    dest = parts.slice(start + Number(lower[start] === 'dvdroot_ps4'));
  } else {
    start = lower.findIndex((p) => /^m\d\d(_\d\d){3}$/.test(p) || (mapResource && /^m\d\d$/.test(p)));
    if (start >= 0) dest = ['map', ...parts.slice(start)];
    else {
      if (!known) return;
      start = parts.length - 1;
      dest = [...known[1].split('/'), file];
    }
  }
  if (dest.length < 2 || !roots.has(dest[0].toLowerCase()))
    throw Error(t('Unknown Bloodborne data path {{path}}', { path: source }));
  dest[0] = dest[0].toLowerCase();
  if (known && /\.(mp4|txt|png|itl|mch|mix|rpc|entryfilelist|loadlist|loadlistlist|worldloadlistlist)$/i.test(file)
      && dest.slice(0, -1).join('/').toLowerCase() !== known[1]) return;
  if (mapResource && (dest[0] !== 'map' || !/^m\d\d(?:_\d\d_\d\d_\d\d)?$/i.test(dest[1]))) return;
  return { source, destination: path.join(...dest), group: parts.slice(0, start).join('/') };
}
async function install(files, choose, t = fallback, dir, allowNative, game) {
  const port = require('./bbport');
  const list = port.entries(files, t).filter(({ name }) => !name.split('/').slice(0, -1).some(p => unpacked.test(p)));
  const language = require('./americas').install(list, dir, game, t);
  if (language) return language;
  const tool = require('./runtime').packages(list, dir, t) || port.toolPackage(list, t);
  if (tool) return tool;
  const native = list.find((f) => /(^|\/)mods\/[^/]+\/native_mod\.json$/i.test(f.name));
  if (native) {
    if (!(await allowNative?.()))
      throw Error(t('This mod needs a compatible native_mods launcher. Replacing run.py is unsupported.'));
    const prefix = native.name.slice(0, native.name.toLowerCase().lastIndexOf('mods/'));
    return port.packageResult(
      list
        .filter((f) => f.name.startsWith(prefix + 'mods/'))
        .map((f) => ({
          source: f.source,
          destination: path.normalize(f.name.slice(prefix.length)),
        })),
      t,
    );
  }
  const saves = list.filter((f) => /^(userdata|backup)00(0\d|10)$/.test(f.leaf));
  if (saves.length) {
    const sets = new Map();
    for (const f of saves) {
      const key = path.dirname(f.name);
      if (!sets.has(key)) sets.set(key, []);
      sets.get(key).push(f);
    }
    const copies = [];
    for (const set of sets.values()) {
      if (!set.some((f) => f.leaf === 'userdata0010') || !set.some((f) => /^userdata000\d$/.test(f.leaf)))
        throw Error(t('Select one complete save set.'));
      const hash = require('crypto').createHash('sha256');
      for (const f of set) {
        const file = path.join(dir, f.name);
        if (require('fs').statSync(file).size !== (f.leaf.endsWith('0010') ? 262144 : 1310720))
          throw Error(t('Select one complete save set.'));
        hash.update(f.leaf).update(require('fs').readFileSync(file));
      }
      const folder = hash.digest('hex').slice(0, 16);
      for (const f of set)
        copies.push({
          source: f.source,
          destination: path.join('tools', 'Vortex', 'Saves', folder, 'SPRJ0005', f.leaf),
        });
    }
    return port.packageResult(copies, t);
  }
  let extras = require('./presets').collect(list, dir, t);
  const presets = extras.filter((row) => row.destination === path.join('tools', 'Vortex', 'Presets', 'bbport.ini'));
  if (presets.length > 1) {
    if (!choose) throw Error(t('Select one version interactively or repack one option.'));
    const source = await choose(presets.map((row) => row.source));
    if (!presets.some((row) => row.source === source)) throw Error(t('No version selected.'));
    extras = extras.filter((row) => !presets.includes(row) || row.source === source);
  }
  const patches = dir ? port.patchFiles(list, dir, t) : [];
  const needsLookup = game && list.some(({ name }) => {
    const parts = name.toLowerCase().split('/').slice(0, -1);
    return !parts.some((part) => roots.has(part)) || roots.has(parts.at(-1));
  });
  const names = needsLookup ? await dataPaths.inventory(game, roots) : undefined;
  const rows = await dataPaths.resolve(list.map(({ source }) => route(source, t, names)).filter(Boolean), choose, t);
  if (!rows.length && !patches.length && !extras.length) {
    const appearance = await require('./transmog').install(list, dir, game, choose, t);
    if (appearance) return appearance;
    const csv = require('./param-csv').install(
      list.filter(f => !f.name.split('/').slice(0, -1).some(part => backup.test(part))), dir, game, t);
    if (csv) return csv;
    throw Error(t('Unsupported Bloodborne archive.'));
  }
  const selected = await require('./variants').select(rows, choose, t, list, dir);
  const instructions = selected
    .map(({ source, destination }) => ({ type: 'copy', source, destination }));
  const nativeFolder = (source) => {
    const parts = source.split(/[\\/]/);
    const i = parts.findIndex((n) => n.toLowerCase() === 'mods');
    if (/^Bloodborne-Standalone-[a-zA-Z0-9._-]+$/.test(parts[0]) && parts[1]?.toLowerCase() === 'dvdroot_ps4')
      return parts[0];
    if (i < 0 || !parts[i + 2]) return;
    const sub = parts[i + 2].toLowerCase();
    if (roots.has(sub) || sub === 'dvdroot_ps4' || sub === 'app0' || /^cusa\d{5}$/.test(sub))
      return parts[i + 1];
  };
  if (patches.length || extras.length || instructions.some((row) => nativeFolder(row.source))) {
    const folder = !patches.length
      ? 'Vortex-' +
        require('crypto')
          .createHash('sha256')
          .update(extras[0]?.destination || instructions[0].source)
          .digest('hex')
          .slice(0, 12)
      : path.basename(patches[0].destination, path.extname(patches[0].destination));
    port.entries([folder], t);
    const data = instructions.map(({ source, destination }) => {
      return {
        source,
        destination: path.join('mods', nativeFolder(source) || folder, 'dvdroot_ps4', destination),
      };
    });
    return port.packageResult([...patches, ...extras, ...data], t);
  }
  // BBPort's built-in debug menu checks for raw fonts before it starts.
  if (dir && ['ccm', 'tpf'].every(ext => instructions.some(row =>
    row.destination.toLowerCase() === path.join('adhoc', 'font', 'dbgfont14h.' + ext)))) {
    for (const ext of ['ccm', 'tpf']) {
      const destination = path.join('font', 'DbgFont14h.' + ext);
      if (instructions.some(row => row.destination.toLowerCase() === destination.toLowerCase())) continue;
      const raw = instructions.find(row => row.destination.toLowerCase() === path.join('adhoc', destination).toLowerCase());
      const file = path.join(dir, raw.source);
      const fs = require('fs');
      if (fs.statSync(file).size > 16 * 1024 * 1024) throw Error(t('Unsupported Bloodborne archive.'));
      instructions.push({ type: 'generatefile', destination, data: fs.readFileSync(file) });
    }
  }
  return { instructions };
}
module.exports = { install, route };
