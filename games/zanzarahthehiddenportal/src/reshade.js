'use strict';
const fs = require('fs').promises;
const path = require('path');
const https = require('https');
const os = require('os');
const { createHash } = require('crypto');
const exec = require('util').promisify(require('child_process').execFile);
const game = 'zanzarahthehiddenportal';
const notice = 'zan-reshade-dependencies';
const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const tar = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'tar.exe');
const opts = {windowsHide:true,timeout:30000,maxBuffer:16000000,encoding:'buffer'};
const base = 'https://raw.githubusercontent.com/';
const quint = base+'martymcmodding/qUINT/98fed77b26669202027f575a6d8f590426c21ebd/Shaders/';
const sweet = base+'CeeJayDK/SweetFX/93ddf39b357f5da534ed6d34ba4ec8cc7dcfa361/Shaders/SweetFX/';
const standard = base+'crosire/reshade-shaders/fd0022170615ce0d8162d219bff07232fa6dd84f/Shaders/';
const runtime = 'https://reshade.me/downloads/ReShade_Setup_6.9.0.exe';
const wrapper = 'https://github.com/dege-diosg/dgVoodoo2/releases/download/2.87.6/dgVoodoo2_87_6.zip';
const shaders = 'reshade-shaders/Shaders/';
const assets = [
  ['dinput.dll',runtime,'9c8acb80dbe72a59205625a1cd3e5495064d47aa0e43515241e427d4592b4c19','ReShade32.dll'],
  ['DDraw.dll',wrapper,'f68cd82bfb585c9b6676c6282b0fac713c9567eae624bc991c5bcfe5881c7bef','MS/x86/DDraw.dll'],
  ['D3DImm.dll',wrapper,'85aa1d15d6880dbe927458f6a045a631264ba128528010b7296ec5c3a640e0ac','MS/x86/D3DImm.dll'],
  ['qUINT_mxao.fx',quint,'fdd84443706a92753ac255d9912ceb5f8e03a4bba88ddfb06a85b5654a9590e1'],
  ['qUINT_bloom.fx',quint,'8973665f7db55018bc1c0585bc1aa569c25c916e2012be255835c200cb102d8e'],
  ['qUINT_common.fxh',quint,'30cf03a1869e33e9b92f09f79ac9217c001472d014ab91ef3e87e0d41e3f55ec'],
  ['FXAA.fx',sweet,'51c253997af3da6a48d3eb3359ef1f8da9565e7ceec6369fe151858568ca9a03'],
  ['FXAA.fxh',sweet,'26435f77adef392fd751ed6a648a05d375c57ac88d00bbad19653c75ac9c36fa'],
  ['ReShade.fxh',standard,'6dabfbbaf968c3871905d2ea17f96572ff7b1cec01310b5d0e5252b66b30174f'],
  ['ReShadeUI.fxh',standard,'78adf672df47460297eb9fe6dd238d2aafa24510b52b84feb1a745dff70eb901'],
].map(([name,url,hash,entry])=>({name,hash,entry,url:entry?url:url+name,
  dest:entry?name:shaders+(url===quint?'qUINT/':'SweetFX/')+name}));

async function optional(file,limit=4194304) {
  try {
    const stat=await fs.stat(file);
    if (!stat.isFile() || stat.size>limit) return Buffer.alloc(0);
    return await fs.readFile(file);
  } catch(e) { if(e.code!=='ENOENT') throw e; }
}
const wrapperHash='9afa493396feec7108f42a2d97661eef96bbaac5addf0dfb5cfbc3001cd76a0a';

async function bundleWrapper(dest) {
  const cached=process.env.ZAN_DGVOODOO_ARCHIVE;
  const bytes=cached?await fs.readFile(cached):await fetchBytes(wrapper);
  if(sha(bytes)!==wrapperHash)throw Error('SHA256 Â· '+wrapper);
  const tmp=await fs.mkdtemp(path.join(os.tmpdir(),'zan-wrapper-'));
  try {
    const archive=path.join(tmp,'dgVoodoo.zip');
    await fs.writeFile(archive,bytes,{flag:'wx'});
    await fs.mkdir(path.join(dest,'dgVoodoo'));
    for(const f of assets.filter(f=>f.url===wrapper)) {
      const data=(await exec(tar,['-xOf',archive,f.entry],opts)).stdout;
      if(sha(data)!==f.hash)throw Error('SHA256 · '+f.name);
      await fs.writeFile(path.join(dest,'dgVoodoo',f.name),data,{flag:'wx'});
    }
  } finally {await fs.rm(tmp,{recursive:true,force:true});}
  // Private builds can carry an offline cache. Only accept pinned inputs.
  const cache=process.env.ZAN_PRIVATE_RESHADE_CACHE;
  if(cache) {
    await fs.mkdir(path.join(dest,'graphics'),{recursive:true});
    for(const f of assets.filter(f=>f.url!==wrapper)) {
      const data=await fs.readFile(path.join(cache,f.dest));
      if(sha(data)!==f.hash)throw Error('SHA256 Â· '+f.name);
      await fs.writeFile(path.join(dest,'graphics',f.name+'.bin'),data,{flag:'wx'});
    }
  }
}

const oldDefaults='[General]\r\nOutputAPI = d3d11_fl11_0\r\n[DirectXExt]\r\nDepthBuffersBitDepth = forcemin24bit\r\n';
const defaults=oldDefaults+'[DirectX]\r\ndgVoodooWatermark = false\r\n';

async function scan(system,wrapperOnly=false) {
  const required=new Set(), presets=[], missing=[], manual=[];
  const files=await fs.readdir(system,{withFileTypes:true});
  const pair=assets.slice(1,3);
  const wrappers=await Promise.all(pair.map(f=>optional(path.join(system,f.name),16777216)));
  if(wrappers.every(b=>!b) && !files.some(f=>/^(ddraw|d3dimm)\.dll$/i.test(f.name))) missing.push(...pair);
  else if(!wrappers.every(b=>b?.includes(Buffer.from('dgVoodoo','utf16le'))))manual.push('DDraw.dll + D3DImm.dll');
  const config={};
  const dg=await optional(path.join(system,'dgVoodoo.conf'));
  if(!manual.length) {
    if(!dg) config['dgVoodoo.conf']=defaults;
    else if(!/^[ \t]*DepthBuffersBitDepth\s*=\s*forcemin24bit\b/im.test(dg.toString()) || !/^[ \t]*OutputAPI\s*=\s*d3d11/im.test(dg.toString()))
      manual.push('dgVoodoo.conf Â· D3D11 / forcemin24bit');
  }
  if(wrapperOnly)return {presets,missing,manual,config};
  for(const item of files) {
    if(!(item.isFile() || item.isSymbolicLink()) || !/\.ini$/i.test(item.name) || /^reshade\.ini$/i.test(item.name)) continue;
    const ini=(await optional(path.join(system,item.name)))?.toString('utf8');
    const line=ini?.match(/^\s*Techniques\s*=\s*([^\r\n]+)/im)?.[1];
    if(!line?.trim()) continue;
    presets.push(item.name);
    for(const m of line.matchAll(/@([^,\\/\r\n]+\.fx)\s*(?=,|$)/gi)) required.add(m[1].toLowerCase());
  }
  if(!presets.length) return {presets,missing,manual,config};
  const found=new Set();
  async function walk(dir) {
    let list;
    try { list=await fs.readdir(dir,{withFileTypes:true}); }
    catch(e){ if(e.code==='ENOENT')return; throw e; }
    for(const item of list) {
      if(item.isDirectory()) await walk(path.join(dir,item.name));
      if(item.isFile() || (item.isSymbolicLink() && (await fs.stat(path.join(dir,item.name))).isFile())) found.add(item.name.toLowerCase());
    }
  }
  await walk(path.join(system,shaders));
  if(required.has('quint_mxao.fx')||required.has('quint_bloom.fx'))required.add('quint_common.fxh');
  if(required.has('fxaa.fx')) for(const h of ['fxaa.fxh','reshade.fxh','reshadeui.fxh'])required.add(h);
  for(const name of required) {
    if(found.has(name))continue;
    const file=assets.find(a=>a.name.toLowerCase()===name);
    if(file) missing.push(file);
    else manual.push(name);
  }
  // Existing DLLs may belong to another loader. Never replace or stack proxies.
  const proxies=files.filter(f=>/^(dxgi|d3d11|dinput8?|d3d9|reshade32|winmm|version|opengl32)\.dll$/i.test(f.name));
  let installed=false;
  for(const file of proxies) {
    const dll=await optional(path.join(system,file.name),33554432);
    if(dll?.includes(Buffer.from('ReShade32.dll','utf16le'))) installed=true;
  }
  if(!installed) {
    if(proxies.length) manual.push(...proxies.map(p=>p.name));
    else missing.push(assets[0]);
  }
  const ini=await optional(path.join(system,'ReShade.ini'));
  if(!ini) {
    const preset=presets.length===1 ? 'PresetPath=.\\'+presets[0]+'\r\n' : '';
    config['ReShade.ini']='[GENERAL]\r\n'+preset+'EffectSearchPaths=.\\reshade-shaders\\Shaders\\**\r\nTextureSearchPaths=.\\reshade-shaders\\Textures\\**\r\n[DEPTH]\r\nDepthCopyBeforeClears=1\r\n[INPUT]\r\nInputProcessing=2\r\n';
  } else if(!/^[ \t]*DepthCopyBeforeClears\s*=\s*1\b/im.test(ini.toString()))manual.push('ReShade.ini Â· DepthCopyBeforeClears=1');
  return {presets,missing,manual,config};
}

function fetchBytes(url,hops=0,limit=24000000) {
  return new Promise((resolve,reject)=>{
    const headers={'User-Agent':'Mozilla/5.0 (Vortex ZanZarah)'};
    if(url===runtime)headers.Referer='https://reshade.me/';
    const req=https.get(url,{headers},res=>{
      res.on('error',reject);
      if([301,302,303,307,308].includes(res.statusCode) && hops<5 && /^https:\/\/(release-assets\.githubusercontent\.com|codeload\.github\.com)\//.test(res.headers.location)){
        res.resume();
        return resolve(fetchBytes(res.headers.location,hops+1,limit));
      }
      if(res.statusCode!==200){res.resume();return reject(Error(new URL(url).hostname+' HTTP '+res.statusCode));}
      let size=0;
      const chunks=[];
      res.on('data',chunk=>{
        size+=chunk.length;
        if(size>limit)res.destroy(Error('Download too large'));
        else chunks.push(chunk);
      });
      res.on('end',()=>resolve(Buffer.concat(chunks)));
    });
    req.on('error',reject);
    req.setTimeout(30000,()=>req.destroy(Error('HTTPS timeout')));
  });
}

// Use only the verified x86 entries. Never execute a downloaded installer.
async function pack(tmp,missing) {
  for(const file of missing) {
    const {url,entry,hash,dest}=file;
    let data;
    if(url===wrapper) {
      data=await fs.readFile(path.join(__dirname,'dgVoodoo',file.name));
    } else {
      data=await optional(path.join(__dirname,'graphics',file.name+'.bin'),16000000);
      if(!data && entry) {
        const bytes=await fetchBytes(runtime);
        if(sha(bytes)!=='da0cd5c7b1e310e657458d69a88593249f5b484c3df925d81ed862a5e1bf175a')throw Error('SHA256 · '+url);
        const archive=path.join(tmp,'ReShade.zip');
        // Offset of the embedded ZIP in the pinned 6.9.0 setup.
        await fs.writeFile(archive,bytes.subarray(155648));
        data=(await exec(tar,['-xOf',archive,entry],opts)).stdout;
      } else if(!data) data=await fetchBytes(url);
    }
    if(sha(data)!==hash)throw Error('SHA256 Â· '+file.name);
    const out=path.join(tmp,'System',dest);
    await fs.mkdir(path.dirname(out),{recursive:true});
    await fs.writeFile(out,data,{flag:'wx'});
  }
  const target=path.join(tmp,packageName(missing)+'.zip');
  await exec(tar,['-a','-cf',target,'System'],{...opts,cwd:tmp});
  return target;
}

function packageName(files) {
  if(files.every(f=>f.url===wrapper))return 'ZanZarah-dgVoodoo2-2.87.6';
  if(files.every(f=>f.url===runtime))return 'ZanZarah-ReShade-Runtime-6.9.0';
  return 'ZanZarah-ReShade-Shaders-'+sha(files.map(f=>f.hash).sort().join()).slice(0,12);
}
function packages(files) {
  return [files.filter(f=>f.url===wrapper),files.filter(f=>f.url===runtime),
    files.filter(f=>!f.entry)].filter(group=>group.length);
}
// Vortex retains downloads when a game is unmanaged. Verify the contents,
// since the ZIP timestamps change each time we package the bundled DLLs.
async function cachedPackage(state,selectors,files) {
  if(!selectors.downloadPathForGame)return;
  const name=packageName(files)+'.zip';
  const entry=Object.entries(state.persistent?.downloads?.files||{}).find(([,d])=>
    d.state==='finished' && d.game?.includes(game) && d.localPath===name);
  if(!entry)return;
  const cached=path.join(selectors.downloadPathForGame(state,game),name);
  try {
    if((await fs.stat(cached)).size>16000000)return;
    const names=(await exec(tar,['-tf',cached],opts)).stdout.toString().trim().split(/\r?\n/);
    const expected=files.map(f=>'System/'+f.dest);
    const dirs=new Set();
    for(const n of expected) {
      for(let dir=path.posix.dirname(n);dir!=='.';dir=path.posix.dirname(dir))dirs.add(dir+'/');
    }
    expected.push(...dirs);
    if(JSON.stringify(names.sort())!==JSON.stringify(expected.sort()))return;
    for(const f of files) {
      if(sha((await exec(tar,['-xOf',cached,'System/'+f.dest],opts)).stdout)!==f.hash)return;
    }
    return entry[0];
  } catch {return;}
}


async function allEffectsArchive(tmp,system) {
  const catalog=(await fetchBytes(base+'crosire/reshade-shaders/list/EffectPackages.ini')).toString('utf8');
  const sections=catalog.split(/^\s*\[[^\]\r\n]+\]\s*$/m).slice(1);
  if(!sections.length)throw Error('Empty ReShade effect catalog');
  const existing=new Set();
  async function walk(dir,visit) {
    for(const entry of await fs.readdir(dir,{withFileTypes:true}).catch(e=>{if(e.code==='ENOENT')return [];throw e;})) {
      const file=path.join(dir,entry.name);
      if(entry.isDirectory())await walk(file,visit);
      else if(entry.isFile())await visit(file);
    }
  }
  await walk(path.join(system,shaders),file=>{if(/\.fx$/i.test(file))existing.add(path.basename(file).toLowerCase());});
  for(const [index,section] of sections.entries()) {
    const fields=Object.fromEntries(section.split(/\r?\n/).filter(l=>l.includes('=')).map(l=>[l.slice(0,l.indexOf('=')).trim(),l.slice(l.indexOf('=')+1).trim()]));
    const url=fields.DownloadUrl;
    if(!url || !/^https:\/\/github\.com\/[\w.-]+\/[\w.-]+\/archive\/[\w./-]+\.zip$/.test(url))throw Error('Unsupported effect package: '+fields.PackageName);
    const archive=path.join(tmp,'source-'+index+'.zip');
    await fs.writeFile(archive,await fetchBytes(url,0,200000000));
    const entries=(await exec(tar,['-tf',archive],opts)).stdout.toString().trim().split(/\r?\n/);
    const denied=new Set((fields.DenyEffectFiles||'').toLowerCase().split(',').map(x=>x.trim()));
    for(const kind of ['Shaders','Textures']) {
      const target=(kind==='Shaders'?fields.InstallPath:fields.TextureInstallPath)||'.\\reshade-shaders\\'+kind;
      const relative=target.replace(/\\/g,'/').replace(/^\.\//,'');
      if(!new RegExp('^reshade-shaders/'+kind+'(?:/[\\w.-]+)*,{selectors,actions},active,rootPath,t,ensureClosed) {
  const {api}=context;
  let busy=false;
  function current() {
    if(!api.getState || !active() || !rootPath()) return;
    const profile=selectors.activeProfile?.(api.getState());
    if(!profile || profile.gameId!==game) return;
    const id=profile.id;
    const system=path.join(rootPath(),'System');
    function guard() {
      if(!active() || selectors.activeProfile(api.getState())?.id!==id ||
          !rootPath() || path.join(rootPath(),'System')!==system) throw Error(t('Profile changed. Check graphics setup again.'));
    }
    return {system,guard,id};
  }
  async function check(activate) {
    if(busy)return;
    const session=current();
    if(!session){api.dismissNotification?.(notice);return;}
    let baseReport=await scan(session.system,true);
    session.guard();
    // Upgrade only the exact file generated by earlier extension builds.
    if(activate && !baseReport.manual.length && !baseReport.missing.length) {
      const file=path.join(session.system,'dgVoodoo.conf');
      if((await optional(file))?.toString()===oldDefaults && !busy) {
        busy=true;
        try {
          await ensureClosed(t('Close ZanZarah before installing graphics components.'));
          session.guard();
          if((await optional(file))?.toString()===oldDefaults)
            await fs.appendFile(file,defaults.slice(oldDefaults.length));
        } finally {busy=false;}
      }
    }
    // Never start a nested deployment or undo a user disabling the mod.
    const installed=Object.values(api.getState().persistent?.mods?.[game]||{})
      .some(mod=>/^ZanZarah-dgVoodoo2-/i.test(mod.id));
    if(activate && !busy && (!installed || !baseReport.missing.length) && !baseReport.manual.length &&
        (baseReport.missing.length || Object.keys(baseReport.config).length)) {
      busy=true;
      try {
        await install(session,baseReport,true);
        baseReport=await scan(session.system,true);
      } finally {busy=false;}
    }
    const needsBase=baseReport.missing.length || baseReport.manual.length || Object.keys(baseReport.config).length;
    let report=needsBase ? baseReport : await scan(session.system);
    session.guard();
    const mods=api.getState().persistent?.mods?.[game]||{};
    const hasPackage=packages(report.missing).some(group=>mods[packageName(group)]);
    if(activate && !busy && !needsBase && report.presets.length && !hasPackage &&
       !report.manual.length && (report.missing.length || Object.keys(report.config).length)) {
      busy=true;
      try {
        await install(session,report,false);
        report=await scan(session.system);
      } finally {busy=false;}
    }
    session.guard();
    if(report.missing.length || report.manual.length || Object.keys(report.config).length) {
      api.sendNotification({id:notice,type:'warning',message:needsBase?t('Check dgVoodoo2 for ZanZarah startup'):t('Check ZanZarah ReShade dependencies'),
        actions:[{title:needsBase?t('Review dgVoodoo2'):t('Review dependencies'),action:()=>review(!!needsBase)}]});
    } else api.dismissNotification?.(notice);
  }
  async function install(session,report,wrapperOnly) {
    const {system,guard,id}=session;
    const closed=()=>ensureClosed(t('Close ZanZarah before installing graphics components.'));
    guard();
    await closed();
    if(report.missing.length) {
      const temp=await fs.mkdtemp(path.join(os.tmpdir(),'zan-reshade-'));
      try {
        const prepared=[];
        for(const group of packages(report.missing)) {
          const cached=await cachedPackage(api.getState(),selectors,group);
          const dir=await fs.mkdtemp(path.join(temp,'package-'));
          prepared.push({cached,archive:cached?null:await pack(dir,group)});
        }
        guard();
        await closed();
        if(JSON.stringify(await scan(system,wrapperOnly))!==JSON.stringify(report)) throw Error(t('Files changed. Check graphics setup again.'));
        const mods=[];
        for(const {cached,archive} of prepared) {
          guard();
          const dl=cached || await new Promise((resolve,reject)=>{
            if(!api.events.emit('import-downloads',[archive],ids=>ids?.[0]?resolve(ids[0]):reject(Error(t('Archive import failed.'))),true))
              reject(Error(t('Archive import failed.')));
          });
          guard();
          mods.push(await new Promise((resolve,reject)=>{
            if(!api.events.emit('start-install-download',dl,{allowAutoEnable:false},(err,mid)=>
              err||!mid?reject(err||Error(t('Dependency installation failed.'))):resolve(mid)))
              reject(Error(t('Dependency installation failed.')));
          }));
        }
        guard();
        await closed();
        await actions.setModsEnabled(api,id,mods,true,{allowAutoDeploy:false,installed:true});
        guard();
        await new Promise((resolve,reject)=>{
          if(!api.events.emit('deploy-mods',err=>err?reject(err):resolve(),id))reject(Error(t('Dependency deployment failed.')));
        });
        guard();
        for(const file of report.missing) {
          if(sha(await fs.readFile(path.join(system,file.dest)))!==file.hash)throw Error('SHA256 Â· '+file.name);
        }
      } finally {await fs.rm(temp,{recursive:true,force:true});}
    }
    await closed();
    guard();
    // Writable settings belong to the game. Do not link them to staging or
    // change an existing user preset, input mode or wrapper configuration.
    for(const [name,value] of Object.entries(report.config)) {
      guard();
      await fs.writeFile(path.join(system,name),value,{flag:'wx'});
    }
  }
  async function installAll(session) {
    const {system,guard,id}=session;
    const tmp=await fs.mkdtemp(path.join(os.tmpdir(),'zan-all-effects-'));
    try {
      await ensureClosed(t('Close ZanZarah before installing graphics components.'));
      const archive=await allEffectsArchive(tmp,system);
      guard();
      await ensureClosed(t('Close ZanZarah before installing graphics components.'));
      if(!archive)return;
      const dl=await new Promise((resolve,reject)=>{
        if(!api.events.emit('import-downloads',[archive],ids=>ids?.[0]?resolve(ids[0]):reject(Error(t('Archive import failed.'))),true))
          reject(Error(t('Archive import failed.')));
      });
      guard();
      const mid=await new Promise((resolve,reject)=>{
        if(!api.events.emit('start-install-download',dl,{allowAutoEnable:false},(err,mid)=>err||!mid?reject(err||Error(t('Dependency installation failed.'))):resolve(mid)))
          reject(Error(t('Dependency installation failed.')));
      });
      guard();
      await actions.setModsEnabled(api,id,[mid],true,{allowAutoDeploy:false,installed:true});
      await new Promise((resolve,reject)=>{
        if(!api.events.emit('deploy-mods',err=>err?reject(err):resolve(),id))reject(Error(t('Dependency deployment failed.')));
      });
    } finally {await fs.rm(tmp,{recursive:true,force:true});}
  }
  async function review(wrapperOnly=false) {
    if(busy)return;
    const session=current();
    if(!session)return;
    busy=true;
    try {
      const report=await scan(session.system,wrapperOnly);
      session.guard();
      const names=report.missing.map(f=>f.name);
      const config=Object.keys(report.config);
      const baseOnly=wrapperOnly || !report.presets.length;
      const add=baseOnly?t('Set up dgVoodoo2'):t('Install missing dependencies');
      const canInstall=names.length || config.length;
      const body=[
        baseOnly?t('dgVoodoo2 lets ZanZarah use Direct3D 11. No ReShade preset or internet connection is required.'):report.presets.join(', '),
        report.missing.some(f=>f.url===runtime) && 'ReShade 6.9.0 Â· x86 (dinput.dll)',
        report.missing.some(f=>f.url===wrapper) && 'dgVoodoo2 2.87.6 Â· x86 (Direct3D 11)',
        names.length && (baseOnly?t('Included with this extension'):t('Install bundled files and download missing ReShade components'))+'\n'+names.join(', '),
        config.length && t('Create missing settings files')+'\n'+config.join(', '),
        report.manual.length && t('Review manually')+'\n'+report.manual.join('\n'),
        canInstall && t('Vortex will enable and deploy the new files. Existing settings stay unchanged.'),
        !canInstall && !report.manual.length && (baseOnly?t('dgVoodoo2 is ready.'):t('ReShade dependencies are installed.')),
      ].filter(Boolean).join('\n\n');
      const presetLabel=t('Required by installed presets');
      const allLabel=t('All available effects');
      const answer=await api.showDialog('question',wrapperOnly?'dgVoodoo2':'ReShade',{text:body},wrapperOnly?
        (canInstall?[{label:t('Cancel')},{label:add}]:[{label:t('Close')}]):
        [{label:t('Cancel')},{label:presetLabel},{label:allLabel}]);
      if(wrapperOnly) {
        if(!canInstall||answer.action!==add)return;
        await install(session,report,true);
      } else {
        if(answer.action!==presetLabel&&answer.action!==allLabel)return;
        if(canInstall)await install(session,report,false);
        if(answer.action===allLabel)await installAll(session);
      }
      api.sendNotification({type:'success',message:baseOnly?t('dgVoodoo2 is ready.'):t('Installed missing ReShade files.')});
    } catch(e) {api.showErrorNotification(t('Graphics setup failed'),e,{allowReport:false});}
    finally {busy=false;await refresh();}
  }
  async function refresh(activate=false) {
    try {await check(activate===true);}
    catch(e){api.sendNotification({id:notice,type:'warning',message:t('Graphics setup failed')+' Â· '+e.message});}
  }
  context.registerAction('mod-icons',144,'settings',{},'dgVoodoo2',()=>review(true),active);
  context.registerAction('mod-icons',145,'settings',{},'ReShade',()=>review(false),active);
  return refresh;
}
module.exports={fetchBytes,register,scan,pack,assets,bundleWrapper,packages,packageName};
,'i').test(relative)||relative.split('/').includes('..'))throw Error('Invalid effect install path');
      const marker=new RegExp('(?:^|/)'+kind+'/','i');
      let prefix=entries.map(n=>{const m=marker.exec(n);return m?n.slice(0,m.index+m[0].length):null;}).find(Boolean);
      if(!prefix) {
        const ext=kind==='Shaders'?/\.fx$/i:/\.(png|jpe?g)$/i;
        const first=entries.filter(n=>ext.test(n)).sort((a,b)=>a.lastIndexOf('/')-b.lastIndexOf('/'))[0];
        if(!first)continue;
        prefix=first.slice(0,first.lastIndexOf('/')+1);
      }
      for(const entry of entries) {
        if(!entry.startsWith(prefix)||entry.endsWith('/'))continue;
        const tail=entry.slice(prefix.length);
        if(!tail||tail.split('/').some(x=>!x||x==='.'||x==='..'||/[:\\]/.test(x)))continue;
        if(!/\.(fx|fxh|h|png|jpe?g|dds|bmp|tga|webp|hdr|cube|lut|txt|ini|dat|bin)$/i.test(tail))continue;
        const name=path.posix.basename(tail).toLowerCase();
        if(/\.fx$/i.test(tail)&&(denied.has(name)||existing.has(name)))continue;
        const dest=path.join(relative,tail);
        if(await optional(path.join(system,dest),200000000))continue;
        const out=path.join(tmp,'System',dest);
        if(await optional(out,200000000))continue;
        const data=(await exec(tar,['-xOf',archive,entry],{...opts,maxBuffer:100000000})).stdout;
        await fs.mkdir(path.dirname(out),{recursive:true});
        await fs.writeFile(out,data,{flag:'wx'});
        if(/\.fx$/i.test(tail))existing.add(name);
      }
    }
    await fs.rm(archive,{force:true});
  }
  const folder=path.join(tmp,'System');
  if(!(await fs.readdir(folder).catch(e=>{if(e.code==='ENOENT')return [];throw e;})).length)return;
  const target=path.join(tmp,'ZanZarah-ReShade-All-Effects.zip');
  await exec(tar,['-a','-cf',target,'System'],{...opts,cwd:tmp,timeout:180000});
  return target;
}

function register(context,{selectors,actions},active,rootPath,t,ensureClosed) {
  const {api}=context;
  let busy=false;
  function current() {
    if(!api.getState || !active() || !rootPath()) return;
    const profile=selectors.activeProfile?.(api.getState());
    if(!profile || profile.gameId!==game) return;
    const id=profile.id;
    const system=path.join(rootPath(),'System');
    function guard() {
      if(!active() || selectors.activeProfile(api.getState())?.id!==id ||
          !rootPath() || path.join(rootPath(),'System')!==system) throw Error(t('Profile changed. Check graphics setup again.'));
    }
    return {system,guard,id};
  }
  async function check(activate) {
    if(busy)return;
    const session=current();
    if(!session){api.dismissNotification?.(notice);return;}
    let baseReport=await scan(session.system,true);
    session.guard();
    // Upgrade only the exact file generated by earlier extension builds.
    if(activate && !baseReport.manual.length && !baseReport.missing.length) {
      const file=path.join(session.system,'dgVoodoo.conf');
      if((await optional(file))?.toString()===oldDefaults && !busy) {
        busy=true;
        try {
          await ensureClosed(t('Close ZanZarah before installing graphics components.'));
          session.guard();
          if((await optional(file))?.toString()===oldDefaults)
            await fs.appendFile(file,defaults.slice(oldDefaults.length));
        } finally {busy=false;}
      }
    }
    // Never start a nested deployment or undo a user disabling the mod.
    const installed=Object.values(api.getState().persistent?.mods?.[game]||{})
      .some(mod=>/^ZanZarah-dgVoodoo2-/i.test(mod.id));
    if(activate && !busy && (!installed || !baseReport.missing.length) && !baseReport.manual.length &&
        (baseReport.missing.length || Object.keys(baseReport.config).length)) {
      busy=true;
      try {
        await install(session,baseReport,true);
        baseReport=await scan(session.system,true);
      } finally {busy=false;}
    }
    const needsBase=baseReport.missing.length || baseReport.manual.length || Object.keys(baseReport.config).length;
    let report=needsBase ? baseReport : await scan(session.system);
    session.guard();
    const mods=api.getState().persistent?.mods?.[game]||{};
    const hasPackage=packages(report.missing).some(group=>mods[packageName(group)]);
    if(activate && !busy && !needsBase && report.presets.length && !hasPackage &&
       !report.manual.length && (report.missing.length || Object.keys(report.config).length)) {
      busy=true;
      try {
        await install(session,report,false);
        report=await scan(session.system);
      } finally {busy=false;}
    }
    session.guard();
    if(report.missing.length || report.manual.length || Object.keys(report.config).length) {
      api.sendNotification({id:notice,type:'warning',message:needsBase?t('Check dgVoodoo2 for ZanZarah startup'):t('Check ZanZarah ReShade dependencies'),
        actions:[{title:needsBase?t('Review dgVoodoo2'):t('Review dependencies'),action:()=>review(!!needsBase)}]});
    } else api.dismissNotification?.(notice);
  }
  async function install(session,report,wrapperOnly) {
    const {system,guard,id}=session;
    const closed=()=>ensureClosed(t('Close ZanZarah before installing graphics components.'));
    guard();
    await closed();
    if(report.missing.length) {
      const temp=await fs.mkdtemp(path.join(os.tmpdir(),'zan-reshade-'));
      try {
        const prepared=[];
        for(const group of packages(report.missing)) {
          const cached=await cachedPackage(api.getState(),selectors,group);
          const dir=await fs.mkdtemp(path.join(temp,'package-'));
          prepared.push({cached,archive:cached?null:await pack(dir,group)});
        }
        guard();
        await closed();
        if(JSON.stringify(await scan(system,wrapperOnly))!==JSON.stringify(report)) throw Error(t('Files changed. Check graphics setup again.'));
        const mods=[];
        for(const {cached,archive} of prepared) {
          guard();
          const dl=cached || await new Promise((resolve,reject)=>{
            if(!api.events.emit('import-downloads',[archive],ids=>ids?.[0]?resolve(ids[0]):reject(Error(t('Archive import failed.'))),true))
              reject(Error(t('Archive import failed.')));
          });
          guard();
          mods.push(await new Promise((resolve,reject)=>{
            if(!api.events.emit('start-install-download',dl,{allowAutoEnable:false},(err,mid)=>
              err||!mid?reject(err||Error(t('Dependency installation failed.'))):resolve(mid)))
              reject(Error(t('Dependency installation failed.')));
          }));
        }
        guard();
        await closed();
        await actions.setModsEnabled(api,id,mods,true,{allowAutoDeploy:false,installed:true});
        guard();
        await new Promise((resolve,reject)=>{
          if(!api.events.emit('deploy-mods',err=>err?reject(err):resolve(),id))reject(Error(t('Dependency deployment failed.')));
        });
        guard();
        for(const file of report.missing) {
          if(sha(await fs.readFile(path.join(system,file.dest)))!==file.hash)throw Error('SHA256 Â· '+file.name);
        }
      } finally {await fs.rm(temp,{recursive:true,force:true});}
    }
    await closed();
    guard();
    // Writable settings belong to the game. Do not link them to staging or
    // change an existing user preset, input mode or wrapper configuration.
    for(const [name,value] of Object.entries(report.config)) {
      guard();
      await fs.writeFile(path.join(system,name),value,{flag:'wx'});
    }
  }
  async function review(wrapperOnly=false) {
    if(busy)return;
    const session=current();
    if(!session)return;
    busy=true;
    try {
      const report=await scan(session.system,wrapperOnly);
      session.guard();
      const names=report.missing.map(f=>f.name);
      const config=Object.keys(report.config);
      const baseOnly=wrapperOnly || !report.presets.length;
      const add=baseOnly?t('Set up dgVoodoo2'):t('Install missing dependencies');
      const canInstall=names.length || config.length;
      const body=[
        baseOnly?t('dgVoodoo2 lets ZanZarah use Direct3D 11. No ReShade preset or internet connection is required.'):report.presets.join(', '),
        report.missing.some(f=>f.url===runtime) && 'ReShade 6.9.0 Â· x86 (dinput.dll)',
        report.missing.some(f=>f.url===wrapper) && 'dgVoodoo2 2.87.6 Â· x86 (Direct3D 11)',
        names.length && (baseOnly?t('Included with this extension'):t('Install bundled files and download missing ReShade components'))+'\n'+names.join(', '),
        config.length && t('Create missing settings files')+'\n'+config.join(', '),
        report.manual.length && t('Review manually')+'\n'+report.manual.join('\n'),
        canInstall && t('Vortex will enable and deploy the new files. Existing settings stay unchanged.'),
        !canInstall && !report.manual.length && (baseOnly?t('dgVoodoo2 is ready.'):t('ReShade dependencies are installed.')),
      ].filter(Boolean).join('\n\n');
      const answer=await api.showDialog('question',baseOnly?'dgVoodoo2':'ReShade',{text:body},canInstall?
        [{label:t('Cancel')},{label:add}]:[{label:t('Close')}]);
      if(!canInstall || answer.action!==add)return;
      await install(session,report,wrapperOnly);
      api.sendNotification({type:'success',message:baseOnly?t('dgVoodoo2 is ready.'):t('Installed missing ReShade files.')});
    } catch(e) {api.showErrorNotification(t('Graphics setup failed'),e,{allowReport:false});}
    finally {busy=false;await refresh();}
  }
  async function refresh(activate=false) {
    try {await check(activate===true);}
    catch(e){api.sendNotification({id:notice,type:'warning',message:t('Graphics setup failed')+' Â· '+e.message});}
  }
  context.registerAction('mod-icons',144,'settings',{},'dgVoodoo2',()=>review(true),active);
  context.registerAction('mod-icons',145,'settings',{},'ReShade',()=>review(false),active);
  return refresh;
}
module.exports={fetchBytes,register,scan,pack,assets,bundleWrapper,packages,packageName};
