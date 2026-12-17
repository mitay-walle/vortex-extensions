'use strict';
const fs=require('node:fs/promises');
const path=require('node:path');
const exec=require('node:util').promisify(require('node:child_process').execFile);
const digest=b=>require('node:crypto').createHash('sha256').update(b).digest('hex');
const zip='ZanZarah-Studio-1.7.22.zip';
const url='https://github.com/mitay-walle/zanzarah-tools/releases/download/studio-v1.7.22/'+zip;
const sha='4b69436fac7fb5218f9b7ab140c06d12b6c21557310bcdf6181bafccf930a22f';
async function exists(file){
  try{return (await fs.stat(file)).isFile();}catch(e){if(e.code==='ENOENT')return false;throw e;}
}
async function ready(dest){
  for(const name of ['Studio.exe','runtime/node.exe','runtime/IDE/studio.cjs'])
    if(!await exists(path.join(dest,name)))return false;
  return true;
}
async function install(parent,fetchBytes){
  const dest=path.join(parent,'Studio');
  if(await ready(dest))return dest;
  // Never replace a partial installation or user artwork with the pinned build.
  if(await fs.lstat(dest).catch(e=>{if(e.code!=='ENOENT')throw e;}))
    throw Error('Incomplete Studio installation');
  const bytes=await fetchBytes(url,0,47606320);
  if(digest(bytes)!==sha)throw Error('Studio checksum mismatch');
  await fs.mkdir(parent,{recursive:true});
  const tmp=await fs.mkdtemp(path.join(parent,'studio-'));
  try{
    const archive=path.join(tmp,zip),output=path.join(tmp,'portable');
    await fs.writeFile(archive,bytes,{flag:'wx'});
    await fs.mkdir(output);
    await exec(path.join(process.env.SystemRoot,'System32','tar.exe'),['-xf',archive,'-C',output],{windowsHide:true,timeout:60000});
    if(!await ready(output))throw Error('Incomplete Studio archive');
    await fs.rename(output,dest);
    return dest;
  }finally{await fs.rm(tmp,{recursive:true,force:true});}
}
const id='zanzarah-studio-portable',name='ZanZarah Studio Portable';
function registered(tools={}){
  return Object.entries(tools).some(([key,tool])=>{
    if(key===id||tool?.id===id)return true;
    if(!tool)return false;
    if(/^zanzarah\s+studio\s+portable$/i.test(tool.name?.trim()||''))return true;
    // Vortex assigns custom tools random keys. Preserve renamed shortcuts,
    // including temporarily unavailable drives and user-supplied arguments.
    // The hidden built-in System/Studio entry is a different tool.
    return tool.custom && /^studio\.exe$/i.test(path.win32.basename(tool.path||''));
  });
}
let pending;
function ensure(api,actions,game,discovery,t){
  if(!api.store||!discovery?.path||!process.env.LOCALAPPDATA)return;
  if(pending)return pending;
  pending=(async()=>{
    const current=()=>api.getState?.()?.settings?.gameMode?.discovered?.[game] ?? discovery;
    if(registered(current().tools)||typeof actions?.addDiscoveredTool!=='function')return;
    const dir=await install(path.join(process.env.LOCALAPPDATA,'ZanZarah'),require('./reshade').fetchBytes);
    const latest=current();
    if(!latest.path||registered(latest.tools))return;
    api.store.dispatch(actions.addDiscoveredTool(game,id,{id,name,custom:true,hidden:false,
      path:path.join(dir,'Studio.exe'),parameters:['--game',latest.path],workingDirectory:dir,
      executable:null,requiredFiles:[],environment:{},logo:id+'.png'},true));
  })().catch(err=>api.sendNotification({id:'zan-portable',type:'warning',message:t('Studio installation failed')+' · '+err.message}))
    .finally(()=>{pending=undefined;});
  return pending;
}
module.exports={install,ensure};
