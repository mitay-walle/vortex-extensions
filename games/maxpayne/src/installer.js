'use strict';

const rootDir = /^(data|scripts|plugins|reshade-shaders|reshade-presets|sweetfx|trwprofile|e2driver|movies|help|music|sound|textures32)$/i;
const databaseDir = /^(skins|decals|sharedtextures|weapons|projectiles|skin_items|level_items|skeletons|levels|worldspheres|particles|materials|animations)$/i;
const dataDir = /^(database|hud|bitmaps|characters|sounds|menus|menu|levels_data|globalconfig)$/i;
const rootFile = /\.(mpm|ras|ini|dll|conf|asi|cfg|addon32|fx|fxh|vdf|d3d8|toml)$/i;
const matches = (file, re) => file.parts.some(s => re.test(s));
const unique = values => [...new Set(values)];

async function install(files, choose) {
  let rows = [];
  for (const source of files) {
    if (/[\\/]$/.test(source)) continue;
    const parts = source.split(/[\\/]/);
    if (parts.some(s => !s || /[:<>|?*"\x00-\x1f]|[. ]$/.test(s) ||
        /^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i.test(s))) throw new Error('Unsafe archive path: '+source);
    const name = parts.pop();
    if (parts.some(s => /^(__MACOSX|backups?|original files|screenshots)$/i.test(s)) ||
        /^(desktop\.ini|thumbs\.db|\.DS_Store|\._.*)$/i.test(name)) continue;
    rows.push({ source, parts, name });
  }
  async function pick(title, options) {
    if (options.length === 1) return options[0];
    if (!choose) throw new Error(title + ' — install interactively to select an option.');
    const answer = await choose(title, options);
    if (!options.includes(answer)) throw new Error('Invalid selection');
    return answer;
  }
  const destinations = new Map();
  function add(row, parts) {
    const destination = parts.join('\\');
    const key = destination.toLowerCase();
    if (destinations.has(key)) throw new Error('Multiple versions of '+destination+'. Pack only one version.');
    destinations.set(key, { type: 'copy', source: row.source, destination });
  }
  const result = () => ({ instructions: [...destinations.values()] });
  const tool = rows.find(r => /^(MPtoolset|MP2Tools)\.exe$/i.test(r.name));
  if (tool) {
    for (const r of rows) if (tool.parts.every((s,i) => r.parts[i] === s))
      add(r, ['Vortex Tools', 'MPtoolset', ...r.parts.slice(tool.parts.length), r.name]);
    return result();
  }
  // Legacy Beta releases ship standalone installers. Preserve the selected build
  // separately so that enabling the archive never executes it or patches the game.
  const setup = rows.filter(r => /^setup\.exe$/i.test(r.name) && /^(ENG|RUS)$/i.test(r.parts.at(-1)));
  if (setup.length) {
    const language = await pick('Standalone Beta setup language', setup.map(r => r.parts.at(-1)));
    for (const r of rows) {
      const index = r.parts.findIndex(s => s === language || /^FIXES FOR BETA MOD$/i.test(s));
      if (index >= 0) add(r, ['Vortex Tools', 'Beta', ...r.parts.slice(index), r.name]);
    }
    return result();
  }
  const saves = rows.filter(r => /\.mps$/i.test(r.name));
  if (saves.length && !rows.some(r => /\.(ras|mpm)$/i.test(r.name))) {
    for (const r of saves) add(r, ['Vortex Saves', ...r.parts, r.name]);
    return result();
  }
  if (rows.some(r => matches(r, /^FILES$/i) && rootFile.test(r.name)))
    rows = rows.filter(r => matches(r, /^FILES$/i));
  // The Matrix optional profile patches two shared files and adds four data overrides.
  const optional = /^Optional\. Always Neo-Begginer$/i;
  if (rows.some(r => matches(r, optional))) {
    const apply = await pick('Matrix character progression', ['Standard', 'Always Neo-Begginer']);
    const extra = rows.filter(r => matches(r, optional));
    rows = rows.filter(r => !extra.includes(r));
    if (apply !== 'Standard') {
      const targets = extra.map(r => r.parts.slice(r.parts.findIndex(s => optional.test(s))+1).concat(r.name).join('/').toLowerCase());
      rows = rows.filter(r => !targets.some(t => ('/'+r.source.replace(/\\/g,'/').toLowerCase()).endsWith('/'+t)));
      rows.push(...extra);
    }
  }
  if (rows.some(r => /^MaxPayne\.exe$/i.test(r.name))) {
    const mode = await pick('Bundled game files — only install trusted binaries',
      ['Data only', 'Include fixes, keep the current executable', 'Include fixes and replace game executables']);
    if (mode === 'Data only') rows = rows.filter(r => matches(r, /^data$/i) || /\.(mpm|ras)$/i.test(r.name));
    else if (mode.startsWith('Include fixes,')) rows = rows.filter(r => !/\.exe$/i.test(r.name));
  }
  const alternatives = rows.filter(r => matches(r, /^reshade-presets$/i) && /\.ini$/i.test(r.name));
  if (alternatives.length) {
    const selected = await pick('Raytracing preset', ['Default', ...unique(alternatives.map(r => r.parts.at(-1)))]);
    if (selected !== 'Default') {
      const preset = alternatives.find(r => r.parts.at(-1) === selected);
      rows = rows.filter(r => r.name !== preset.name || matches(r, /^reshade-presets$/i));
      add(preset, [preset.name]);
    }
    rows = rows.filter(r => !matches(r, /^reshade-presets$/i));
  }
  if (rows.some(r => matches(r, /^PRESETS FOR LOW CONTRAST DISPLAYS$/i))) {
    const low = await pick('Display contrast', ['Standard', 'Low contrast']) === 'Low contrast';
    rows = rows.filter(r => matches(r, /^PRESETS FOR LOW CONTRAST DISPLAYS$/i) === low || /^dgVoodoo\.conf$/i.test(r.name));
  }
  const presets = rows.filter(r => matches(r, /^(Presets|PRESETS FOR LOW CONTRAST DISPLAYS|IF YOU DONT KNOW WHICH TO PICK|(?:Wide|sRGB) gamut .+)$/i) && /\.ini$/i.test(r.name));
  if (presets.length) {
    const selected = await pick('Select a display preset', unique(presets.map(r => r.parts.at(-1))));
    rows = rows.filter(r => !presets.includes(r) || r.parts.at(-1) === selected);
  }
  if (rows.some(r => /^ReShade Setup\.exe$/i.test(r.name))) {
    // SweetFX pack includes the two injector architectures and a manual setup.
    for (const r of rows.filter(r => /^(ReShade Setup\.exe|EULA\.txt|README\.txt)$/i.test(r.name)))
      add(r, ['Vortex Tools', 'ReShade', r.name]);
  }
  const packages = rows.filter(r => /\.mpm$/i.test(r.name));
  if (packages.length > 1) {
    const selected = await pick('Select custom content', packages.map(r => r.source));
    rows = rows.filter(r => !packages.includes(r) || r.source === selected);
  }
  const language = rows.find(r => /^MP1_(Full|AudioOnly|TextOnly)_.+\.mpm$/i.test(r.name));
  if (language && choose && await pick('Localization loading method (requires compatible base language)',
      ['Choose in launcher (.mpm)', 'Always active (.ras)']) === 'Always active (.ras)') {
    language.name = language.name.replace(/\.mpm$/i, '.ras');
  }
  const data = rows.filter(r => matches(r, /^data$/i));
  const prefix = r => r.parts.slice(0, r.parts.findIndex(s => /^data$/i.test(s))).join('/');
  const variants = unique(data.map(prefix));
  if (variants.length > 1) {
    const selected = await pick('Select a data variant', variants.map(v => v || 'Archive root'));
    rows = rows.filter(r => !data.includes(r) || (prefix(r) || 'Archive root') === selected);
  }
  if (rows.some(r => /^x_data\.ras$/i.test(r.name)) && data.length === 2 &&
      data.every(r => /^payne_max_l0\.(skd|kfs)$/i.test(r.name))) {
    if (await pick('Vanilla Plus model', ['Include trench coat','Keep current model']) === 'Keep current model')
      rows = rows.filter(r => !data.includes(r));
  }
  const asi = rows.filter(r => /\.asi$/i.test(r.name) && !matches(r, rootDir));
  for (const r of rows) {
    const {parts, name} = r;
    if (/\.log$/i.test(name) || (/^(instructions?|инструкция)\.txt$/i.test(name) && matches(r, /^movies$/i))) continue;
    const db = parts.findIndex(s => databaseDir.test(s));
    const root = parts.findIndex(s => rootDir.test(s));
    const loose = parts.findIndex(s => dataDir.test(s));
    if (root >= 0) add(r, [...parts.slice(root), name]);
    else if (db >= 0 && (loose < 0 || db < loose)) add(r, ['data','database', ...parts.slice(db), name]);
    else if (loose >= 0) add(r, ['data', ...parts.slice(loose), name]);
    else if (asi.some(a => a.parts.join('/') === parts.join('/') &&
        name.toLowerCase().startsWith(a.name.slice(0,-4).toLowerCase()))) add(r, ['scripts', name]);
    else if (/^dsoundfix\.reg$/i.test(name) && matches(r, /^support$/i)) add(r, ['support', name]);
    else if (rootFile.test(name) || /^(MaxPayne|SteamExe|dgVoodooCpl)\.exe$/i.test(name)) add(r, [name]);
  }
  if (!destinations.size) throw new Error('No supported Max Payne files found. Preserve the game-relative folders when packing the mod.');
  return result();
}
module.exports = { install };
