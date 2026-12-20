'use strict';
const fs = require('fs').promises;
const path = require('path');
const { execFile } = require('child_process');
const { promisify } = require('util');
const { selectors, util, actions, log } = require('vortex-api');
const {inspect, parse, patch, stock} = require('./resolution');
const controls = require('./controls');
const gameId = 'zanzarahthehiddenportal';
const run = promisify(execFile);
const system = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32');
const options = { windowsHide: true, timeout: 10000 };

async function ensureClosed(message) {
  const { stdout } = await run(path.join(system, 'tasklist.exe'), ['/FO','CSV','/NH'], options);
  if (/^"(zanthp|zanzarah)\.exe"/im.test(stdout)) throw Error(message || 'Close ZanZarah before changing the game executable.');
}

function translator(api) {
  return (key, replace) => api.translate?.(key, { ns:api.NAMESPACE, replace }) ?? key;
}

async function read(file) {
  const info = await fs.lstat(file);
  if (!info.isFile() || info.nlink !== 1 || info.size > 64*1024*1024)
    throw Error('Expected a standalone zanthp.exe. Disable mods supplying the executable first.');
  return fs.readFile(file);
}

async function snapshot(root) {
  const file = path.join(root, 'System', 'zanthp.exe');
  const backup = file + '.vortex-resolution.bak';
  const current = await read(file);

  let original;
  try { original = await read(backup); }
  catch (err) { if (err.code !== 'ENOENT') throw err; }
  const { clean, flags, oldPreset } = controls.split(current, original);
  const state = inspect(clean);
  if ((flags.menu || flags.labels || flags.invert) && !state.supported) throw Error('Unsupported game build.');
  if (original && !original.equals(clean)) {
    // Restore only if this backup reproduces the entire active executable.
    const expected = patch(original, state.modes, state.existingFov);
    if (!clean.equals(expected)) throw Error('zanthp.exe has changed outside Vortex. Check the original backup before proceeding.');
  }
  return { file, backup, current, original, state, flags, clean, oldPreset };
}

async function commit(session, next) {
  const { file, backup, current, original } = session;
  await ensureClosed();
  if (original && !(await read(backup)).equals(original)) throw Error('Backup changed. Reopen the dialog.');
  if (!original) await fs.writeFile(backup, current, { flag: 'wx' });
  if (!(await read(backup)).equals(original || current)) throw Error('Backup verification failed.');
  const temp = file + '.vortex-' + require('crypto').randomBytes(8).toString('hex') + '.tmp';
  await fs.writeFile(temp, next, { flag: 'wx' });
  try {
    if (!(await read(temp)).equals(next)) throw Error('Patch verification failed.');
    if (!(await read(file)).equals(current)) throw Error('zanthp.exe changed. Reopen the dialog.');
    await fs.rename(temp, file);
  } finally {
    await fs.unlink(temp).catch(err => { if (err.code !== 'ENOENT') throw err; });
  }
}

// A backup also records that the default layout has already been offered.
// Never replace a user's later choice, even when they return to arrow keys.
async function initializeBindings(root, oldPreset) {
  const file = path.join(root,'Configs','game.cfg');
  const backup = file+'.vortex-bindings.bak';
  const repairBackup = file+'.vortex-bindings-v2.bak';
  let initialized = false;
  let current;
  try {
    try { await fs.lstat(repairBackup); return; }
    catch (err) { if (err.code !== 'ENOENT') throw err; }
    try { await fs.lstat(backup); initialized = true; if (!oldPreset) return; }
    catch (err) { if (err.code !== 'ENOENT') throw err; }
    const info = await fs.lstat(file);
    if (!info.isFile() || info.nlink!==1 || info.size>65536) return;
    current = await fs.readFile(file);
  } catch (err) { if (err.code==='ENOENT') return; throw err; }
  const repaired = oldPreset && controls.modernBindings(current,true);
  if (repaired) return commit({file,backup:repairBackup,current},repaired);
  const next = !initialized && controls.modernBindings(current);
  if (next) await commit({file,backup,current},next);
}

async function hasTools(root,features={}) {
  // Keep the installed Tools 1.0 pair compatible during the UI Upscale update.
  // Never mix bridge and renderer files from different builds.
  const legacy = {
    'ZanBridge.dll':'9C75EF014C885E67E2C809FDC72AD0A24B0FC1F15599C4EC798D4E4602441C49',
    'ZanUI.dll':'A46863DCABBF7B5BA87506283AC1A1F51FA5E5AFD0F2ECE539D49127CF63772F',
  };
  const versions = {
    'ZanBridge.dll':'A57BC904836B22A3518352B060C2CB0F955F99E4FF57474BF4D0DEE9BC7A61C2',
    'ZanUI.dll':'6B033F31FB0AB215E1A8A655A31CF760FCF455A77A1E3227495367E982B2D4C2',
  };
  try {
    await fs.access(path.join(root,'Configs','ZanUI','Overview.json'));
    const studio = {
      'ZanBridge.dll':'A1D5767DF862175912D770DA24B53FD1C017A6F57F2F12A145AC1D8416DA8C8A',
      'ZanUI.dll':'44D4F460DD965408EB52D1A3D8118DD0599A82E66605EB41EB56BFC165EAF102',
    };
    const kit = {
      'ZanBridge.dll':'560E6A2708F52E4F836EB1A2749710F0AEEF19A05CE9C02BDF834AC06BC1113C',
      'ZanUI.dll':'BA3C557D5CE9B39EBFECA093B70F5CEEB5AE62A1037EC1E68C98735C3CE61336',
    };
    const modalPair={"ZanBridge.dll": "9520081112F9E6407A3256B6EDCD69B9F3B9A62262B50B8CA0F7AACEA5DAA9FE", "ZanUI.dll": "946D92297BF23D5EC1B2D8E66F3A98804C0D8718103078F97C865AC143A82A4B"};
    const horizontalPair={"ZanBridge.dll": "539B347A3F4AC12E1F107E0E2913677DFF4CA1BD6141FF4ABC39E98FAA16C3DC", "ZanUI.dll": "1AFE5B964981CDD3F75854D827EAC51FF2006C7D20A4F1FBF1B52B07FBC36FD8"};
    const pointerBridge='B9271BB494B297551DB51EC1510D0CCAF75E784A524D9D03071006543EC6DCE2';
    const pointerUI='05539B4970DAB265AAAF14A836956F1DB17DE0C263E521548DAFE634F22D6E8C';
    const bookPair={'ZanBridge.dll':'AB2AEEFEEB323B8F64ADBB5C93F1DDF370DA278B54BC89D06928FE4E459167EB','ZanUI.dll':'62916F07027FAADF5DCB4C74FA2963571BEEBB07C5E4C779B105DE78A72C1BD1'};
    const alignedBook={...bookPair,'ZanBridge.dll':'6EB29D4D905E3A279C7B2CE2C9DD800DBCA8CEDA0B3C091D6BA7F773B2538EEC'};
    let pointerPairs=[bookPair,alignedBook,
      {'ZanBridge.dll':pointerBridge, 'ZanUI.dll':'491EDAD3E548E773CCA5520F6F83C7D421E87A7A374815A0076BD3B8633B5598'},
      {'ZanBridge.dll':pointerBridge, 'ZanUI.dll':pointerUI},
      {'ZanBridge.dll':'A30123C4824A52C07E129FE827C43E10FFA9BA94A9C8DDDA0E210C57908CAF6F', 'ZanUI.dll':pointerUI},
      {'ZanBridge.dll':'2507036DF2A8EC75ABC01BF59C5B367446D2DA6ED7B78E6CE818F89C2B425261', 'ZanUI.dll':pointerUI},
      {'ZanBridge.dll':'BDF2B0BFF9787392683D187F1FEE37511C74BA587F9613BF2AE59140F99F2DA4', 'ZanUI.dll':pointerUI},
      {'ZanBridge.dll':'5AEA2083167A05A2284F8400DA8BFDDB296961565D45CC14E0316B1A17E16640', 'ZanUI.dll':pointerUI},
      {'ZanBridge.dll':'04AA70E93CEE246DE8A5C703028E1D3070C9D7657A10B7981520F6EAB1034621', 'ZanUI.dll':'837F580FC43778171FAA0D10B2691361396BA9C74BEA5C6ABF3EAC371CB7E02D'},
      {'ZanBridge.dll':'9B8CF1C58B0105849AE7A96F7584C9067CC859870013CB8CC112715F38B7C1AD', 'ZanUI.dll':'837F580FC43778171FAA0D10B2691361396BA9C74BEA5C6ABF3EAC371CB7E02D'},
      {'ZanBridge.dll':'823C4A8D54DC2F91766C8986A833DF2585C5A4A46FA1014A22E15E48FE957638', 'ZanUI.dll':'0C86ADCA96435CC9BF51B4A96D487BE710AB25EB4ACEDCB73F3D2045332977C9'},
      {'ZanBridge.dll':'823C4A8D54DC2F91766C8986A833DF2585C5A4A46FA1014A22E15E48FE957638', 'ZanUI.dll':'70E1C6597433AD41837DD92FD721712F89B6D9EA0A37A4A7021B9F6969A60014'},
      {'ZanBridge.dll':'823C4A8D54DC2F91766C8986A833DF2585C5A4A46FA1014A22E15E48FE957638', 'ZanUI.dll':'FB342B0DE45C70D60AD258A24AADDD86DAF6822686909E24FFD2F29E6AE05F93'},
      {'ZanBridge.dll':'823C4A8D54DC2F91766C8986A833DF2585C5A4A46FA1014A22E15E48FE957638', 'ZanUI.dll':'837F580FC43778171FAA0D10B2691361396BA9C74BEA5C6ABF3EAC371CB7E02D'},
    ];
    let horizontal=true, modal=true, current=true, previous=true, designer=true, paired=true;
    for (const [name,sha] of Object.entries(versions)) {
      const file = path.join(root,'System',name);
      if ((await fs.stat(file)).size > 1024*1024) return false;
      const hash = require('crypto').createHash('sha256').update(await fs.readFile(file)).digest('hex').toUpperCase();
      pointerPairs = pointerPairs.filter(pair => pair[name] === hash);
      horizontal = horizontal && hash === horizontalPair[name];
      modal = modal && hash === modalPair[name];
      paired = paired && (hash === kit[name] || (name === 'ZanUI.dll' &&
        ['E84616837F41C5296021F68B5C4E5350B08619473D17A694515E76C56B0F8169',
         '63DD3D53D8266A073A13D6F0722648A282C41BEC9BE341392D01361BBD4BDAD0',
         '70338AAE0CE8EBFE6E9CDF69CF1B7F0732546DEBE66B6B6C543DA572008C24BC',
         '9E92FF4941C1DE6FF727D8E3BBC526C7CA2D87CD5A3A2054DB54649C4D7BBC10',
         '224AD02082AF5C95FA45161276395074F0ECFA0D2B9A9F8E72FB31B6E1780578',
         '26A10E74E8F7639FD2D1ACD968A327DE69C8E6B275B063B4A4CB76CF5B272753',
         '5B838746FDEA1C89B6DCED4FC9F50A8E7CB5E5E62C90754F00AF21DD9FD53FC9',
         '96FEFD4BE84880380144287B551FDBB622687992E9AB056F87DADC1557FDF729',
         '2290407AC4021B97F7621DD10791590E503EEE7ED2F852E2F3B8960853BA5EFD',
         '039DF47BCFE185623EBD753BD3AFDA3476A7FF3C0004793E9DF5094287CC5CEE'].includes(hash)));
      current = current && hash === sha;
      previous = previous && hash === legacy[name];
      designer = designer && (hash === studio[name] ||
        (name === 'ZanUI.dll' && ['019683A8D34DDEC2BA5AE031DF54BD6F33B30A37B86F02400A6C3943E1268CE9',
          '1BB3D755B39C362C13DA2D49F3C6094430EC1095A123B3CD29A201860E0951CE',
          '508E86462D7E6D677CD2BD541F1B99720C3D7C24AF18F475E2BF294F7B4F60A5'].includes(hash)));
    }
    if(pointerPairs.includes(bookPair) || pointerPairs.includes(alignedBook)){
      const config=path.join(root,'Configs','ZanUI','FairyBook.json');
      features.book=await fs.stat(config).then(s=>s.isFile() && s.size<=65536,e=>{
        if(e.code!=='ENOENT')throw e;
        return false;
      });
    }
    return pointerPairs.length > 0 || horizontal || modal || paired || current || previous || designer;
  } catch (e) { if(e.code==='ENOENT') return false; throw e; }
}

// Only the approved 1.7/1.7.1 bundle exposes the optional patch engine.
// Verify and compile the same bytes. Never load a module by a deployed path.
async function optionalTools(root) {
  const file=path.join(root,'System','ZanScripts','ZanDeploy.cjs');
  try {
    if((await fs.stat(file)).size>262144)return;
    const bytes=await fs.readFile(file);
    const digest=require('crypto').createHash('sha256').update(bytes).digest('hex');
    if(!['317c31a834e5f940a365873aafd6bebd64cea3594b662b5a7991017c23cc6f06',
         '80f4be6112601fa2b2b699bb5268c425d17315fb2349b465200a4842427c84ec',
         'bc0f4c96f129503c22a4582cda91256217dc2385a63df78cb0f7b7c55775bf12',
         '19cdbea3ce9624cc30b74152faa7ac77afa58cb32f60dbed3af35b3a1b9b7276',
         '7302c844700cc2dbb9e531e14e9945c0d9f1192c7910015f4ece72c5478b1797',
      '8b6d5eaca099c70b849a05ca9e85e458c36ae67ec81899633df6557126c10b52',
      '01ee4f97e3da913558da4eb9d0fafde9e9dfb4d8a8217251ba5f2823f4cdaf9b',
      '5dbabf58e880dc1ca67d1b651c74be844deaa40ad656241a904f65c474a7fa6c',
         '15f866ca402ee0af4e4c9f976e244dd9eb3b28a9ed9ab0d55e3eafafbb65b8dc',
         'a4b7e17f5f2a49e16856a9ddc07ccb36b43cb394617b169d0fe277e71a080f32',
         '9d9ec540b98b007aaa952177c7a01ccd29bc03b3f388877f9ee281fdbfd9ed99',
         '6262884354cc3cde8fd0d6f68a08d804635c3abb26cd725b43770d55bc47e73d',
         '212e933640f9864f41fb9e9a8dc7e7b7b41e8e073c4ce35eecf8c0d0966e8043',
         '14697922e9a8f4bd10c2826cc050c9156853228fce0484f99dfe4b9c4cc307f3',
         '69c0be1c49d77e2d78e70e1f924b9ad42c2acaa2ceceff2bd1f444b8567ecc4c'].includes(digest))return;
    // 1.7 exports its disk writer by default. Use only its buffer API.
    const source=bytes.toString('utf8').split('const deployModule=')[0];
    return require('node:vm').compileFunction(source+'\nreturn controlsModule;',['require'])(require);
  } catch(err) { if(err.code!=='ENOENT')throw err; }
}

async function autoFlags(root, invert) {
  let labels = false;
  try {
    const file = path.join(root,'Data','_fb0x02.fbs');
    const info = await fs.stat(file);
    if (info.isFile() && info.size <= 16*1024*1024) labels = controls.englishUI(await fs.readFile(file));
  } catch (err) {
    if (err.code !== 'ENOENT') throw err;
  }
  let overhaul;
  try {
    const file = path.join(root,'Configs','ZanZarah-Overhaul.json');
    if ((await fs.stat(file)).size <= 128 * 1024)
      overhaul = await fs.readFile(file);
  } catch (err) { if (err.code !== 'ENOENT') throw err; }
  const engine=await optionalTools(root);
  const menu=!!engine && (engine.acceptsPreset?.(overhaul) || !!controls.approved(overhaul));
  const features={};
  return {engine,invert:menu && invert, labels, menu, overhaul, display:true, tools:await hasTools(root,features), ...features, state:await require('./state-hooks').available(root),
    fairyGuard:await require('./state-hooks').available(root,'guard'),
    verbose:await require('./state-hooks').available(root,true),
    ...await engine?.artworkFlags?.(root,require('./merge').packedSheet)};
}

// Optional per-install preset, independent of the Vortex profile and UI language.
// Once selected, the in-game video menu controls which slot is active.
async function primaryModes() {
  const cmd='Add-Type -AssemblyName System.Windows.Forms; $s=[Windows.Forms.Screen]::PrimaryScreen.Bounds; Write-Output ($s.Width.ToString()+"x"+$s.Height)';
  try {
    const {stdout}=await run(path.join(system,'WindowsPowerShell','v1.0','powershell.exe'),['-NoProfile','-NonInteractive','-Command',cmd],options);
    const m=/^(\d+)x(\d+)$/.exec(stdout.trim());
    if(m)return require('./resolution').desktopModes(+m[1],+m[2]);
  } catch { /* Leave existing display slots unchanged if the query fails. */ }
}

async function syncControls(root) {
  await ensureClosed();
  const session = await snapshot(root);
  if (!session.state.supported) return;
  let base = session.clean;
  let modes = session.state.modes;
  const preset = path.join(root,'Configs','ZanZarah-Widescreen.json');
  const automatic = path.join(root,'Configs','ZanZarah-AutoDisplay.txt');
  let generated;
  try {generated=await fs.readFile(automatic,'utf8');} catch(err){if(err.code!=='ENOENT')throw err;}
  let remember=false;
  let customModes = false;
  try {
    modes = parse(JSON.parse(await fs.readFile(preset,'utf8')));
    customModes = true;
    if (!session.state.existingFov || modes.join() !== session.state.modes.join()) {
      base = patch(session.original || base, modes, true);
    }
  } catch (err) { if (err.code !== 'ENOENT') throw err; }
  if(!customModes && (modes.join()===stock.join() || modes.join()===generated)){
    const desktop=await primaryModes();
    if(desktop && desktop.join()!==modes.join()){
      modes=desktop;
      base=patch(session.original || base,modes,true);
      remember=true;
    }
  }
  const flags = await autoFlags(root,session.flags.invert);
  // The UI hooks live in the Steam display section. A fresh game has no
  // widescreen preset. Keep all three existing modes when creating it.
  if (flags.upscale && base === session.clean && !session.state.existingFov) {
    base = patch(session.original || base, modes, true);
  }
  // Remove only the exact temporary stock-mode layout on UI removal.
  if (!customModes && !flags.upscale && session.flags.upscale && session.original &&
      base === session.clean && modes.join() === stock.join() &&
      base.equals(patch(session.original, modes, true))) base = session.original;
  const next = controls.compose(base, flags, modes, flags.engine);
  if (flags.menu) await initializeBindings(root,session.oldPreset);
  if (!next.equals(session.current)) await commit(session,next);
  if(remember)await fs.writeFile(automatic,modes.join());
}

function init(context) {
  const { api } = context;
  const discovery = () => selectors.discoveryByGame(api.getState(), gameId);
  const rootPath = () => discovery()?.path;
  const diagnostics = require('./diagnostics');
  const saves = require('./save-game-config')(rootPath, () => ensureClosed('Close ZanZarah before restoring saves.'), () => discovery()?.store);
  const extension = Object.create(context);
  Object.defineProperty(extension, 'registerGame', { value(game) {
    const file = 'System/Studio/Studio.exe';
    // Link deployment checks source-prefixed paths. Exclude compiler inputs there too.
    game.details={...game.details,ignoreDeploy:[...(game.details?.ignoreDeploy||[]),
      path.join('**','Configs','ZanMerge','**','*')]};
    game.supportedTools = [...(game.supportedTools || []), {
      id:'zanzarah-studio', name:'ZanZarah Studio', relative:true,
      executable:()=>file, requiredFiles:[file,'System/Studio/Studio.cmd','System/Studio/IDE/studio.cjs'],
    }];
    context.registerGame(game);
  }});
  Object.defineProperty(extension, 'registerInstaller', { value(id, priority, test, install, ...rest) {
    // Leave complete FOMOD packages to the native Vortex options installer.
    const supports = (files, game, ...args) =>
      game === gameId && files.some(f => /(^|[\\/])fomod[\\/]ModuleConfig\.xml$/i.test(f))
        ? Promise.resolve({ supported:false, requiredFiles:[] })
        : test(files, game, ...args);
    context.registerInstaller(id, priority, supports, async (...args) => {
      if (args[2] === gameId) {
        const merged = require('./merge').install(args[0],args[1],translator(api));
        if (merged) return merged;
        const plan = await require('./fixer').select(args[0], api, translator(api));
        if (plan) return plan;
      }
      const result = await install(...args);
      for (const step of result.instructions) {
        if (step.type !== 'error') continue;
        const parts = step.source.match(/^(Unsafe path|Duplicate save|Choose one variant before installing): (.*)$/);
        const t = translator(api);
        step.source = parts ? t(parts[1]) + ': ' + parts[2] : t(step.source);
      }
      return args[2]===gameId?require('./merge').packageClaims(result,args[1],translator(api)):result;
    }, ...rest);
  } });
  require('./gdl-entry').register(extension, saves);
  const active = () => selectors.activeGameId(api.getState()) === gameId;
  const t = translator(api);
  const checkReShade = require('./reshade').register(context,{selectors,actions},active,rootPath,t,ensureClosed);
  if (context.registerMerge) require('./merge').register(context,selectors,util,t,log);
  async function logs() {
    if (!active() || !rootPath()) return;
    try { await diagnostics.show(api, rootPath(), t); }
    catch (err) { api.showErrorNotification(t('Game logs'), err, {allowReport:false}); }
  }
  // Serialize activation, deployment and launch notifications. Never write a
  // running game or trust a stale profile flag over the deployed database.
  let pending = Promise.resolve();
  function sync(render=false,purge=false) {
    pending = pending.then(async () => {
      if (!active() || !rootPath()) return;
      const root=rootPath();
      await syncControls(root);
      if(render){
        const staging=selectors.installPathForGame(api.getState(),gameId);
        if(staging&&require('./merge').syncRendered(root,staging,purge)){
          // Re-evaluate the independent HD artwork flags with the new images.
          await syncControls(root);
        }
      }
    }).catch(err => {
      if (err.message === 'Close ZanZarah before changing the game executable.') return;
      api.sendNotification({type:'warning', id:'zan-controls-sync', message:t(err.message)});
    });
    return pending;
  }
  context.registerStartHook(150, 'zanzarah-controls', async input => {
    if (active() && /^(zanthp|zanzarah)\.exe$/i.test(path.basename(input.executable))) {
      await sync();
      const root = rootPath();
      if (root && active()) require('./window').watchWindow(root, input.executable, () =>
        api.sendNotification({type:'warning', id:'zan-window', message:t('Could not manage the ZanZarah window.')}));
    }
    return input;
  });
  context.once(() => {
    diagnostics.watch(api,active,rootPath,t,logs,undefined,undefined,diagnostics.runtime,dir=>{
      const state=api.getState(),profile=selectors.activeProfile(state);
      const enabled=Object.values(state.persistent.mods[gameId]||{}).filter(m=>profile?.modState?.[m.id]?.enabled);
      return diagnostics.duelSources(dir,selectors.installPathForGame(state,gameId),enabled);
    },async issue=>{
      if(!active())return;
      const state=api.getState(),profile=selectors.activeProfile(state);
      const staging=selectors.installPathForGame(state,gameId);
      const message=await require('./merge').blockedMessage(staging,profile?.id,issue,t);
      api.sendNotification({id:'zan-guard-'+issue.slot,type:'warning',message});
    });
    async function activate() {
      await sync();
      if(active() && api.store)void require('./studio-install').ensure(api,actions,gameId,discovery(),t);
      await checkReShade(true);
    }
    api.events?.on('gamemode-activated', id => id === gameId ? activate() : checkReShade());
    for (const event of ['did-deploy','did-purge']) api.onAsync(event, id=>{
      if(api.getState().persistent.profiles[id]?.gameId===gameId)return sync(true,event==='did-purge');
    });
    // Let Vortex release its deployment lock before installing dependencies.
    api.onAsync('did-deploy',async()=>{if(active())setTimeout(()=>checkReShade(true),500);});
    if (api.getState) return activate();
  });
  return true;
}
module.exports = { default:init };

