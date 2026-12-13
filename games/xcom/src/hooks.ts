import * as fs from 'fs';
import * as path from 'path';

const voices: Record<string,[string,number,string,number]> = require('./voices.js');
function voice(name:string) {
  return voices[name.replace(/(?:_Bank\d*)?_SF\.upk$/i,'').toLowerCase()];
}
function voiceConfig(name:string) {
  const match=voice(name);
  if (!match || !/_SF\.upk$/i.test(name)) return [];
  const [type,language,archetype]=match;
  return ['VoicePackageInfo=(VoiceType=eCharVoice_'+type+',Language='+language+',ArchetypeName="'+archetype+'")'];
}

type Options = {
  root?: string;
  ew?: boolean;
  choose?: (title: string, values: string[]) => Promise<string>;
  select?: (title: string, values: string[]) => Promise<string[]>;
};
const loc = 'int|deu|esn|fra|ita|pol|rus|kor|jpn|cht|chn|ptb|esp|brz';
const localized = new RegExp('\\.(' + loc + ')$', 'i');
const installer = /^(?:Long[ _-]?War|LW[ _-]?Rebalance|LWR\b|setup\b).*\.exe$/i;
const save = /(?:^save\d+$|\.(?:sav|xcomsave|save)$)/i;
const docs = /^(?:_?read[ _-]?me|change[ _-]?log|licen[cs]e|legal note|install instructions|instructions|patchupk_mod_example)/i;
const support = /^\s*(?:UPK_FILE\s*=|\/\*<CONFIG>)/im;
const slash = (s: string) => s.replace(/\\/g, '/');
const unique = (a: string[]) => [...new Set(a)];

export function clean(s: string) {
  const name = slash(s);
  if (name.split('/').some(v => !v || /[<>:"|?*\x00-\x1f]|[. ]$/.test(v)
    || /^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i.test(v))) throw Error('Unsafe archive path: ' + s);
  return name;
}

export async function plan(files: string[], dir: string, opt: Options) {
  async function pick(title: string, values: string[]) {
    if (values.length === 1) return values[0];
    const value = await opt.choose?.(title, values);
    if (!value || !values.includes(value)) throw Error(title + ' (interactive installation required)');
    return value;
  }
  let entries = files.filter(s => !/[\\/]$/.test(s)).map(source => {
    const file = clean(source);
    if (/\.(xcom-vortex-original|vortex_backup|xcompatch)$/i.test(file)) throw Error('Reserved Vortex path: ' + file);
    return { source, file, name: path.posix.basename(file) };
  }).filter(e => !/(^|\/)(__MACOSX|\.git|backup[s]?|original files|source(?: files.*)?|src|documentation)\//i.test(e.file)
    && !/\.(uc|pdf|md|rtf|html?|bak|orig)$/i.test(e.name) && !docs.test(e.name));
  const generated: {type:string, destination:string, data:string}[] = [];
  const result = new Map<string, { type: string, source: string, destination: string }>();
  function copy(source: string, destination: string) {
    const key = clean(destination).toLowerCase();
    if (result.has(key)) throw Error('Conflicting alternatives for ' + destination + '. Extract one version.');
    result.set(key, { type: 'copy', source, destination });
  }
  const done = () => {
    if (!result.size && !generated.length) throw Error('No deployable XCOM content. Check the author’s installation instructions.');
    return { instructions: [...result.values(), ...generated] };
  };
  if (!entries.length) return done();
  if (entries.some(e => /^(?:XComGame|XComEW|XCOMLauncher)\.exe$/i.test(e.name))) throw Error('Game executable replacement requires manual review.');
  // #54 bundles an external configuration helper plus mutually exclusive EU/EW presets.
  if (entries.some(e => /\/UberMod\/Enemy(?:Unknown|Within)-files\//i.test(e.file))) {
    const edition = opt.ew === false ? 'EnemyUnknown' : await pick('Uber Mod edition', ['EnemyWithin', 'EnemyUnknown']);
    const presets = entries.filter(e => e.file.toLowerCase().includes('/ubermod/'+edition.toLowerCase()+'-files/') && /\.ini$/i.test(e.name));
    const selected = await pick('Uber Mod preset',unique(presets.map(e=>path.posix.dirname(e.file))));
    for (const e of presets.filter(e=>path.posix.dirname(e.file)===selected))
      copy(e.source,(edition === 'EnemyWithin'?'XEW/':'')+'XComGame/Config/'+e.name);
    for (const e of entries) {
      const helper=e.file.match(/(?:^|\/)(XCOMModHelper\/.+)$/i)?.[1];
      if (helper) copy(e.source,'Vortex XCOM/Tools/'+helper);
    }
    return done();
  }
  const setup = entries.find(e => installer.test(e.name) && !/manager|editor|tool/i.test(e.name));
  const tool = entries.find(e => /ToolBoks.*\.exe$/i.test(e.name)) || ['PatcherGUI','LWModManager','XComToolBoks','PatchUPK','innoextract']
    .map(name => entries.find(e => e.name.toLowerCase() === name.toLowerCase()+'.exe')).find(Boolean);
  const loose = entries.some(e => /\.(upk|u|int|tpf|bik|asi|fx)$/i.test(e.name)
    || /(^|\/)(XEW|XComGame|Binaries|Config|CookedPCConsole)\//i.test(e.file));
  const program = setup || tool || (!loose && entries.find(e => /\.(exe|bat|cmd|jar|ahk|ps1)$/i.test(e.name)));
  if (program || entries.some(e => /^Class-Forge\//i.test(e.file))) {
    const folder = tool && /toolboks/i.test(tool.name) ? 'Tools/ToolBoks' : setup ? 'Installers' : tool ? 'Tools/' + tool.name.slice(0,-4) : 'Tools/' + (program?.name || 'Class-Forge');
    const prefix = program ? program.file.slice(0, -program.name.length) : '';
    for (const e of entries) {
      const relative = e.file.startsWith(prefix) ? e.file.slice(prefix.length) : e.file;
      copy(e.source, 'Vortex XCOM/' + folder + '/' + relative);
    }
    return done();
  }
  if (entries.some(e => /\.tpf$/i.test(e.name))) {
    for (const e of entries.filter(e => /\.(tpf|dds)$/i.test(e.name) || /^texmod.exe$/i.test(e.name)))
      copy(e.source, 'Vortex XCOM/TexMod/' + (/^texmod.exe$/i.test(e.name) ? 'Texmod.exe' : e.file));
    entries = entries.filter(e => !/\.(tpf|dds|txt)$/i.test(e.name) && !/^texmod.exe$/i.test(e.name));
    if (!entries.length) return done();
  }
  if (entries.every(e => save.test(e.name) || /^(profile\.bin|.*\.txt)$/i.test(e.name)) && entries.some(e => save.test(e.name))) {
    for (const e of entries.filter(e => save.test(e.name))) copy(e.source, 'Vortex XCOM/Saves/' + e.file);
    return done();
  }
  // Choose coherent directory trees, never resolve colliding files independently.
  for (const pattern of [/^(.*?\/)?((?:EW|LW [\d.]+) version|(?:1440|2160|1080)p)\//i,
    /^(.*\/)?(INI for [^/]+|INI standalone|Brainrot Mission Names[^/]*|Dril Mission Tips)\//i]) {
    const options = unique(entries.flatMap(e => e.file.match(pattern)?.[0] || []));
    if (options.length > 1) {
      const chosen = await pick('Choose the mod variant', options);
      entries = entries.filter(e => !pattern.test(e.file) || e.file.startsWith(chosen));
    }
  }
  const panels = unique(entries.flatMap(e => e.file.match(/^.*?UI Mod Manager [^/]+\//i)?.[0] || []));
  if (panels.length > 1) {
    // #735 readme step 3b overlays UI files on top of the selected edition.
    const chosen = await pick('Add UI Mod Manager? Use 1.4 for EW or 1.5 for Long War.', ['Skip', ...panels]);
    const key = (s:string) => s.replace(/^.*?\/(?:Install_files\/)?(?:xcomgame\/)?/i,'').toLowerCase();
    const overlay = new Set(entries.filter(e=>e.file.startsWith(chosen)).map(e=>key(e.file)));
    entries = entries.filter(e => panels.some(p=>e.file.startsWith(p)) ? e.file.startsWith(chosen) : !overlay.has(key(e.file)));
  }
  if (entries.some(e => /Config_for_LW_ERaT\//i.test(e.file))) {
    const alt = await pick('Squadron Unleashed configuration', ['Standard', 'LW ERaT']);
    entries = entries.filter(e => !/DefaultSquadronUnleashed.ini$/i.test(e.name) ||
      /Config_for_LW_ERaT\//i.test(e.file) === (alt === 'LW ERaT'));
  }
  const baalor = /^defaultgamecore - no class changes\.ini$/i;
  if (entries.some(e => baalor.test(e.name))) {
    const standard = await pick('Baalor Edition classes', ['Use class changes', 'No class changes']) === 'Use class changes';
    entries = entries.filter(e => standard ? !baalor.test(e.name) : !/^DefaultGameCore\.ini$/i.test(e.name));
  }
  // SweetFX #445 includes both roots. EU-only users get only the base binaries.
  if (opt.ew === false && entries.some(e => /^Binaries\//i.test(e.file)))
    entries = entries.filter(e => !/^XEW\/Binaries\//i.test(e.file));
  const both = entries.some(e => /(^|\/)XEW\/(?:XComGame|Binaries|Engine)\//i.test(e.file));
  const explicitEW = entries.some(e => baalor.test(e.name)) || panels.length > 1 || entries.some(e => /(^|\/)(XEW|EW version|LW [\d.]+ version)\//i.test(e.file));
  if (explicitEW && opt.ew === false) throw Error('Enemy Within is required. Install its DLC and select the parent of XEW.');
  const euOnly = entries.every(e => /(?:^|[ _-])EU\.txt$/i.test(e.name));
  const prefix = euOnly ? '' : explicitEW ? 'XEW/' : opt.ew === false ? '' :
    (await pick('Install for which game?', ['Enemy Within / Long War', 'Enemy Unknown'])) === 'Enemy Unknown' ? '' : 'XEW/';
  const data = prefix + 'XComGame/';
  const cooked = data + 'CookedPCConsole/';
  const maps = entries.find(e => /^XComLWRMapPacks.ini$/i.test(e.name));
  const mapDir = maps && path.posix.dirname(maps.file);
  const patches: typeof entries = [];
  const unknown: typeof entries = [];
  for (const e of entries) {
    const { source, file, name } = e;
    if (save.test(name) || /(^|\/)SaveData\//i.test(file)) throw Error('Import saves separately.');
    if (/(^|\/)UI Mod Manager [^/]+\//i.test(file) && !/\/(Install_files|XComGame|Engine)\//i.test(file)) continue;
    if (baalor.test(name)) {
      copy(source, data + 'Config/defaultgamecore.ini');
      continue;
    }
    if (/^_DefaultGame\.ini$/i.test(name)) continue; // #735 preview, not the live INI
    const root = file.match(/(?:^|\/)((?:XEW\/)?(?:XComGame|Binaries|Engine)\/.+)$/i)?.[1];
    const branch = file.match(/(?:^|\/)((?:Config|CookedPCConsole|Localization|Movies|DLC)\/.+)$/i)?.[1];
    const dlc = file.match(/(?:^|\/)(DLC_Day060|DLC_PackIn)\/([^/]+)$/i);
    const skin = file.match(/(?:^|\/)((?:CharSkins|Voice|Mutators|LWRMapPacks)\/.+)$/i)?.[1];
    const shader = file.match(/(?:^|\/)((?:SweetFX|reshade-shaders)\/.+)$/i)?.[1];
    if (root) copy(source, both || /^XEW\//i.test(root) || /(?:^|\/)XCom-Enemy-Unknown\//i.test(file) ? root : prefix + root);
    else if (dlc) copy(source, 'XComGame/DLC/PCConsole/' + dlc[1] + '/Config/' + name);
    else if (branch) copy(source, data + branch);
    else if (mapDir && file.startsWith(mapDir + '/')) copy(source, cooked + 'LWRMapPacks/' + path.posix.basename(mapDir) + '/' + name);
    else if (skin) copy(source, cooked + skin);
    else if (shader) copy(source, prefix + 'Binaries/Win32/' + shader);
    else if (/\.txt$/i.test(name)) {
      const full = path.join(dir, file);
      const text = fs.existsSync(full) ? fs.readFileSync(full,'latin1').replace(/^\xEF\xBB\xBF/, '').trim() : undefined;
      if (text && /^\[INI\]/im.test(text)) copy(source,'Vortex XCOM/Tools/ToolBoks/Custom Mods/'+name);
      else if (text !== undefined && !support.test(text)) unknown.push(e);
      else patches.push(e);
    } else if (/\.(tpf|dds)$/i.test(name) || /^texmod.exe$/i.test(name)) copy(source, 'Vortex XCOM/TexMod/' + file);
    else if (/\.(?:dll|asi|fx|fxh|addon|addon32)$/i.test(name) || /^(reshade|sweetfx|dxgi|d3d9).*\.ini$/i.test(name))
      copy(source, prefix + 'Binaries/Win32/' + name);
    else if (/^Base.*\.ini$/i.test(name)) copy(source, prefix + 'Engine/Config/' + name);
    else if (/\.ini$/i.test(name)) {
      const full = path.join(dir,file);
      const preset = fs.existsSync(full) && /^(Techniques|TechniqueSorting|PreprocessorDefinitions)=/im.test(fs.readFileSync(full,'latin1'));
      copy(source,preset ? prefix+'Binaries/Win32/'+name : data+'Config/'+name);
    }
    else if (localized.test(name)) copy(source, data + 'Localization/' + path.extname(name).slice(1).toUpperCase() + '/' + name);
    else if (/\.bik$/i.test(name)) copy(source, data + 'Movies/' + name);
    else if (/_SF\.upk$/i.test(name) && (file.includes('/') || voice(name))) {
      const match = voice(name);
      const group = match?.[3] === 882 || /^RocketRaccoon\//i.test(file) ? '' :
        (match || /(?:voice|_bank\d*_sf)/i.test(name) ? 'Voice/' : '');
      copy(source, cooked + group + file);
    }
    else if (/^(MiniModsCollection|XComSaveHelper)\.u$/i.test(name)) copy(source, cooked + 'Mutators/' + name);
    else if (/\.(?:u|upk|umap|tfc|uncompressed_size)$/i.test(name)) copy(source, cooked + name);
    else unknown.push(e);
  }
  // Nexus 820, 809, 838, 837, 817, 715, 666, 656, 882. Offer activation
  // separately so users can preserve custom slots and existing loader settings.
  const mutators: Record<string, string[]> = {
    minimodscollection:['Strategic:MiniModsCollection.MiniModsStrategy','Tactical:MiniModsCollection.MiniModsTactical'],
    shivslot:['Strategic:ShivSlot.ShivSlotMutator','Tactical:ShivSlot.ShivSlotMutator'],
    squadronunleashed:['Strategic:SquadronUnleashed.SquadronUnleashed'],
    // #897 Long War 1.1 already registers GenderManager.
    exaltmissionmod:['Strategic:ExaltMissionMod.ExaltMissionMutator'],
    charactercolorizer:['Tactical:CharacterColorizer.CharSkinsMutator'],
    revealmod:['Tactical:RevealMod.RevealModMutator'],
    sightlines:['Tactical:Sightlines.SightlineMutator'],
    loadoutmanager:['Strategic:LoadoutManager.LoadoutManagerMutator'],
  };
  if (opt.select) {
    const choices = unique(entries.flatMap(e => /\.u$/i.test(e.name) && !/^GenderManager\.u$/i.test(e.name)
      ? (mutators[e.name.slice(0,-2).toLowerCase()] || []).map(x => 'arr' + x.replace(':','Mutators='))
      : voiceConfig(e.name)));
    if (entries.some(e=>/^XComMutatorEnabler\.txt$/i.test(e.name))) choices.push('+ModNames="XComMutator.BaseMutatorLoader"');
    if (entries.some(e=>/^_DefaultGame\.ini$/i.test(e.name))) choices.push('+ModNames=XComModShell.UIModManager');
    if (choices.length) {
      const loader=data+'Config/DefaultMutatorLoader.ini';
      const mini=entries.some(e=>/^MiniModsCollection\.u$/i.test(e.name));
      if (mini && opt.root && fs.existsSync(path.join(opt.root,loader))) result.delete(loader.toLowerCase());
      const chosen = await opt.select('Optional configuration entries. Select only missing entries on a compatible installation.', choices);
      for (const line of chosen.filter(x => choices.includes(x))) {
        const [file, section] = line.startsWith('+ModNames') ? ['DefaultGame.ini','XComGame.XComGameInfo'] : line.startsWith('arr') ? ['DefaultMutatorLoader.ini','XComMutator.XComMutatorLoader']
          : ['DefaultContent.ini','XComGame.XComContentManager'];
        generated.push({type:'generatefile', destination:'Vortex XCOM/Patches/' + (prefix ? 'EW/' : 'EU/') + line.replace(/\W/g,'_').slice(-72) + '.xcompatch',
          data:['/*<CONFIG>', 'FILENAME=XComGame/Config/'+file, 'SECTION='+section, 'ADDLINE='+line, '</CONFIG>*/'].join('\r\n')});
      }
    }
  }
  if (patches.length) {
    if (patches.length === 2 && patches.every(e=>/^VirtualRealityTraining( Second Wave)?\.txt$/i.test(e.name))) {
      const version = await pick('Virtual Reality Training variant',patches.map(e=>e.file));
      copy(patches.find(e=>e.file===version)!.source,'Vortex XCOM/Patches/'+(prefix ? 'EW/' : 'EU/')+version+'.xcompatch');
      return done();
    }
    const names = patches.map(e => e.file);
    const selected = opt.select ? await opt.select('Apply these patches on deployment? Select only compatible patches.', names)
      : names.length === 1 && !result.size ? names : undefined;
    if (!selected) throw Error('Select compatible patches interactively.');
    for (const e of patches) if (selected.includes(e.file)) copy(e.source, 'Vortex XCOM/Patches/' + (prefix ? 'EW/' : 'EU/') + e.file + '.xcompatch');
  }
  if (unknown.length && (!result.size || unknown.some(e => !/\.txt$/i.test(e.name)))) {
    const route = await pick('Check author instructions for ' + unknown[0].file, ['Cancel', 'Keep as external resources', 'Game root', 'XComGame', 'CookedPCConsole', 'Voice', 'Win32']);
    const target: Record<string,string> = { 'Keep as external resources':'Vortex XCOM/Resources/', 'Game root':prefix, XComGame:data, CookedPCConsole:cooked, Voice:cooked+'Voice/', Win32:prefix+'Binaries/Win32/' };
    if (route === 'Cancel') throw Error('Unsupported layout. Nothing installed.');
    for (const e of unknown) copy(e.source, target[route] + e.file);
  }
  return done();
}

export async function installXcom(files: string[], dir: string, game: string, options: Options = {}) {
  if (game !== 'xcom') return { instructions: [] };
  try { return await plan(files, dir, options); }
  catch (error) {
    if ((error as Error).name === 'UserCanceled') throw error;
    return { instructions: [{ type: 'error', value: 'fatal', source: (error as Error).message }] };
  }
}
