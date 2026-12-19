'use strict';

const path = require('path');
const fs = require('fs').promises;
const {fs: vortexFs, selectors, util} = require('vortex-api');
const {route,rootType} = require('./routes');
const id = 'guitarheroworldtour';
const modPath = path.join('DATA','MODS');
const exe = 'GHWT.exe';

async function exists(file) {
  try { return (await fs.stat(file)).isFile(); } catch { return false; }
}

async function locate() {
  const bases = [process.env['ProgramFiles(x86)'],process.env.ProgramFiles,process.env.SystemDrive + '\\Games'];
  const candidates = [process.env.GHWTDE_HOME];
  for (const base of bases.filter(Boolean)) {
    for (const folder of ['Guitar Hero World Tour','Guitar Hero World Tour Definitive Edition','GHWTDE']) {
      candidates.push(path.join(base,folder),path.join(base,'Aspyr',folder),path.join(base,'Activision',folder));
    }
  }
  for (const root of candidates) {
    if (root && path.isAbsolute(root) && valid(root)) return root;
  }
  return undefined;
}

const sync = require('fs');
function has(root,name) {
  try {return sync.statSync(path.join(root,name)).isFile();} catch {return false;}
}
function executable(root) {
  return ['GHWT_Definitive.exe','GHWTDE.exe',exe].find(f=>has(root,f)) || exe;
}
function valid(root) {
  return !!root && sync.existsSync(path.join(root,'DATA')) &&
    (executable(root)!==exe || (has(root,exe) && (has(root,'AWL.dll') || has(root,'GHWTDE.dll'))));
}
async function music(root) {
  const found=[],todo=[path.join(root,modPath)];
  while (todo.length && found.length<2) {
    const dir=todo.pop();
    for (const f of await fs.readdir(dir,{withFileTypes:true})) {
      if (f.isSymbolicLink()) continue;
      if (f.isDirectory()) todo.push(path.join(dir,f.name));
      else if (/^menumusic\.ini$/i.test(f.name)) found.push(path.relative(root,dir));
    }
  }
  return found;
}
function init(context) {
  const api=context.api;
  require('./localization').register(context);
  const t = (key, replace) => api.translate(key, { ns: api.NAMESPACE, replace });
  const base=()=>selectors.discoveryByGame(api.getState(),id)?.path;
  const cancel=()=>new util.UserCanceled();
  const labels=()=>({
    optional:t('Include optional content?'),
    native:t('These files run native code when the game starts. Install only if you trust the author.'),
    replace:t('A DLL with this name exists. Replace it? Choose No to keep the current file.'),
    preset:t('Install this configuration in the game root?'),
    variant:t('Select one version'),
    destination:t('Where should these files go?'),
    kept:t('Existing library kept.'),
    asi:t('Check that a compatible 32-bit ASI loader is installed.'),
    shade:t('The preset requires ReShade.'),
    highway:t('A custom highway may need to be assigned in'),
    music:t('Only one menu music pack can be active. Disable the others.'),
    long:t('Long path, consider moving the game.')
  });
  const warn=(kind,detail)=>api.sendNotification({id:id+'-'+kind,type:'warning',title:'GHWT:DE',message:labels()[kind]+'\n'+detail});
  context.registerGame({
    id,name:'Guitar Hero World Tour',logo:'gameart.png',executable,requiredFiles:['DATA'],
    queryPath:locate,queryModPath:()=>modPath,mergeMods:true,requiresCleanup:true,directoryCleaning:'tag',
    details:{nexusPageId:id,supportsSymlinks:false},
    setup:async discovery=>{
      if (!valid(discovery.path)) throw new util.DataInvalid(t('Select a GHWT:DE installation with DATA and a game executable.'));
      await vortexFs.ensureDirWritableAsync(path.join(discovery.path,modPath));
    }
  });
  require('./save-game-manager').registerSaveGamePage(context, {
    folderOnly: true, gameId: id, gameName: 'Guitar Hero World Tour',
  });
  const isRoot=instructions=>instructions.some(x=>x.type==='setmodtype' && x.value===rootType);
  context.registerModType(rootType,25,game=>game===id,()=>base(),async instructions=>isRoot(instructions),
    {get name() { return t('Game Folder'); },mergeMods:true});
  context.registerInstaller(id,25,async (files,gameId)=>({supported:gameId===id,requiredFiles:[]}),
    async (files,dir,gameId,progress,choices,unattended)=>{
      const root=base();
      if (gameId!==id || !valid(root)) throw new util.DataInvalid(t('Select the GHWT:DE game folder.'));
      const ask=async (kind,detail,options)=>{
        if (unattended) throw new util.DataInvalid(t('Interactive installation required.'));
        const no=t('No'),yes=t('Yes'),ok=t('Select'),stop=t('Cancel');
        const body={text:labels()[kind]+'\n'+detail};
        if (options) body.choices=options.map((text,i)=>({id:'c'+i,text,value:i===0}));
        const buttons=options?[stop,ok]:[stop,no,yes];
        const answer=await api.showDialog('question','GHWT:DE',body,buttons.map(label=>({label})));
        if (!answer || answer.action===stop) throw cancel();
        if (!options) return answer.action===yes;
        const chosen=options.find((_,i)=>answer.input?.['c'+i]);
        if (answer.action!==ok || !chosen) throw cancel();
        return chosen;
      };
      try {
        const instructions=await route(files,dir,{choose:ask,confirm:ask,cancel,warn,exists:name=>exists(path.join(root,name))});
        const target=isRoot(instructions)?root:path.join(root,modPath);
        const paths=instructions.filter(x=>x.type==='copy').map(x=>path.join(target,x.destination));
        const full=paths.reduce((a,b)=>a.length>b.length?a:b);
        if (full.length>=260) throw Error(t('Shorten the path: ')+full);
        if (full.length>=180) warn('long',full);
        return {instructions};
      } catch(e) {
        if (e instanceof util.UserCanceled || e instanceof util.DataInvalid) throw e;
        throw new util.DataInvalid('GHWT:DE — '+(e.key ? t(e.key, { path: e.path }) : e.message));
      }
    });
  context.once(()=>{
    api.onAsync('did-deploy',async profileId=>{
      if (api.getState().persistent?.profiles?.[profileId]?.gameId!==id || !valid(base())) return;
      try {
        const packs=await music(base());
        if (packs.length>1) warn('music',packs.join('\n'));
        else api.dismissNotification?.(id+'-music');
      } catch(e) {
        if (e.code!=='ENOENT') api.sendNotification({type:'warning',title:'GHWT:DE',message:e.message});
      }
    });
  });
  return true;
}
module.exports={default:init};
