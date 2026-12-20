'use strict';
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const gameId = 'zanzarahthehiddenportal';
const folder = 'Configs/ZanMerge';
const bundle = 'System/ZanScripts/ZanMerge.cjs';
const renderPlan='Configs/Localization/Rendered/merged.json';
const transformationBuild='aeb52933b2c5086b637ede6e846235ce6df9d7e5149505c76d7bbd6b27c30ffd';
const campaignBuild='6b38ed21f49091444c778ed1f044535c9679dde1a5f8ff7d3188946faec804ae';
const scopedBuild='63cdf2d640f7bcf5ebae1ef9e13e600ab7bc3ca7322defa9a55e6c0c780a38ee';
const renderedTextBuild='40b7675f1957e93a1a59f7fb13b6d0fff0dc2d766b51a63d636201afbe5eb1fd';
const sheet='Resources/Bitmaps/WIZ000T.BMP';
const spatialBuild='8e4c36ac57c481107d72bd0ff260c71d91225435ff5e15e610b37589a1a92ff3';
const iconBuild='4ba79aa844aa5af04d91cb03a7e6965c579e9ab1baab089d731654b2ad67f45d';
const inlineSheets=['CLS000','CLS001','FSP000','INF000','LOG000'];
function atlas(rel) {
  return rel===sheet||rel==='Resources/Bitmaps/ITM000T.BMP'||
    inlineSheets.some(name=>['T','M'].some(k=>rel==='Resources/Bitmaps/'+name+k+'.BMP'));
}
const modelBuild='23d62357b5a98a9c2e02df1eda84b595c374c8946bb3e4bd4ad7981ecb719c40';
const portraitBuild='ef7dfc14ff81055baf6c6e2f3100c5581341e19090c425090fe89f63701c717e';
const approved = 'c5f9ce873e64d6d2ef7b45fadb8ac87a439f5c8f66af4b2301de634998d37073';
const mixedTables = '8c4d7b9aaa50ac3732472e275690c951a49b14c3abfe63280646ff9356ec7b5e';
const linkedQuests = '78d6853c2a4e4d84a36010c5117b2b2cf1502571fa9c2fbb64a6467e96bcc85a';
const saveRulesOnly = '48ad5900228505368536f4293d10d4ffa852f7c726a3a1476d7cf5a4e446c4e5';
const scenesOnly = 'e25eace4ab9a69b493dcbe097195659beca8b0fee09f3243fcc169d181d94c1c';
const recordsOnly = '51ea5c30071d96a0d1880fe9c09ff1473708eabe132fba2571fccc7f3cd15b1b';
const previous = '6475fc51db330b80f6093ed1c541137f07d57c85d9e73dfac89613efca6ed8ba';
const idPattern = /^[a-z0-9][a-z0-9.-]{0,63}$/;
const version = /^\d{1,7}\.\d{1,7}\.\d{1,7}$/;
const sceneName=/^(?:s[cd]_\d{4}( - [\p{L} ]+)?|md_[a-zA-Z0-9_]+)$/u;
const target = /^(?:Data\/_fb0x0[1-6]\.fbs|Resources\/(?:Textures\/(?:[\w-]+\/)*[\w-]+\.(?:bmp|dds)|Audio\/(?:[\w-]+\/)*[\w-]+\.wav))$/i;
const digest = data => crypto.createHash('sha256').update(data).digest('hex');
function bytes(file,limit) {
  const stat=fs.lstatSync(file);
  if (!stat.isFile() || stat.size>limit) throw Error(path.basename(file));
  return fs.readFileSync(file);
}
function source(file) {
  return JSON.parse(new (require('node:util').TextDecoder)('utf-8',{fatal:true}).decode(bytes(file,16*1024*1024)));
}
function describe(mod) {
  if(mod.identityVersion!==undefined)mod=require('./resource-ids').preview(mod);
  const outputs=new Set(), markers=new Set();
  if(mod.renderedText!==undefined){
    const text=mod.renderedText;
    if(!text||!Object.keys(text).length||Object.keys(text).some(k=>!['layouts','strings','glyphs','language','locales','fallbackLayouts'].includes(k))||
       Object.keys(mod).some(k=>!['version','modId','release','renderedText'].includes(k)))throw Error('Invalid rendered text');
    outputs.add(renderPlan);
    for(const key of Object.keys(text.layouts||{}))markers.add('layout-'+digest(key).slice(0,20));
    for(const key of Object.keys(text.strings||{}))markers.add('label-'+digest(key).slice(0,20));
  }
  function table(db) {
    if (!Number.isInteger(db)||db<1||db>6) throw Error('db');
    outputs.add('Data/_fb0x0'+db+'.fbs');
  }
  if(mod.database?.add!==undefined&&!Array.isArray(mod.database.add))throw Error('records');
  for(const r of mod.database?.sequence||[]) {
    table(r.db);
    markers.add(r.db+'-sequence');
  }
  for(const scene of mod.scenes||[]) {
    if(typeof scene.name!=='string'||!sceneName.test(scene.name)||scene.name.length>90||scene.name.endsWith(' ')||
       !/^[a-f0-9]{64}$/.test(scene.sha256)||!Array.isArray(scene.edits??[])||!Array.isArray(scene.models??[])||
       !Array.isArray(scene.objects??[])||!(scene.edits?.length||scene.models?.length||scene.objects?.length))throw Error('scene');
    outputs.add('Resources/Worlds/'+scene.name+'.scn');
    const prefix='trigger-'+digest(scene.name.toLowerCase()).slice(0,20)+'-';
    for(const e of scene.objects||[]){
      if(!['Lights','3DSamples_v2','Effects','Effects_v2','DynamicModels','WaypointSystem','TextureProperties','Behaviours','Music','AmbientSound'].includes(e.section)||typeof e.key!=='string'||
         !/^(0|[1-9]\d{0,9}):(0|[1-9]\d{0,4})$/.test(e.key))throw Error('scene object');
      markers.add('object-'+prefix.slice(8)+e.section+'-'+e.key.replace(':','-'));
    }
    for(const e of scene.models||[]){
      if(!['Models_v3','FOModels_v4'].includes(e.section)||typeof e.key!=='string'||
         !/^(0|[1-9]\d{0,9}):(0|[1-9]\d{0,4})$/.test(e.key)||!e.values||!Object.keys(e.values).length)throw Error('model');
      for(const field of e.add?['add']:Object.keys(e.values)){
        if(!['name','position','direction','scale','parameters','color','add'].includes(field))throw Error('field');
        markers.add('model-'+prefix.slice(8)+e.section+'-'+e.key.replace(':','-')+'-'+field);
      }
    }
    for(const e of scene.edits||[]) {
      if(typeof e.key!=='string'||!/^(0|[1-9]\d{0,9}):(0|[1-9]\d{0,4})$/.test(e.key))throw Error('trigger');
      markers.add(prefix+e.key.replace(':','-'));
    }
  }
  for(const r of mod.database?.add||[]) {
    table(r.db);
    const key=r.db+'-'+r.uid+'-record';
    if(typeof r.uid!=='string'||!/^[A-F0-9]{8}$/.test(r.uid)||!/^[A-F0-9]{8}$/.test(r.template)||markers.has(key))throw Error('record');
    markers.add(key);
  }
  for(const c of mod.database?.changes||[]) {
    table(c.db);
    if(!/^[A-F0-9]{8}$/.test(c.uid)||!/^[a-zA-Z0-9]{1,48}$/.test(c.key))throw Error('field');
    markers.add(c.db+'-'+c.uid+'-'+c.key);
  }
  for(const s of mod.scripts||[]) {
    if(!/^[45]-[A-F0-9]{8}-[1-5]$/.test(s.id))throw Error('script');
    const [db,uid,j]=s.id.split('-');
    table(Number(db));
    markers.add(db+'-'+uid+'-'+(db==='4'?'use':['','trigger','init','update','defeated','victorious'][j]));
  }
  if(mod.state!==undefined) {
    if(!Array.isArray(mod.state)||!mod.state.length)throw Error('state');
    outputs.add('Configs/ZanState.rules');
  }
  for(const h of mod.handlers||[]) {
    if(h.quest!==undefined) {
      if(h.event!=='NpcInteraction'||!/^[A-F0-9]{8}$/.test(h.uid))throw Error('quest');
      markers.add('5-'+h.uid+'-quest');
      if(h.quest?.defeat) {
        const uid=h.quest.defeat.uid;
        if(typeof uid!=='string'||!/^[A-F0-9]{8}$/.test(uid)||uid===h.uid)throw Error('quest target');
        markers.add('5-'+uid+'-quest');
        outputs.add('Configs/ZanState.rules');
      }
    }
    table(h.event==='ItemUsed'?4:5);
    if(h.event==='NpcModelReady'&&/^[A-F0-9]{8}$/.test(h.uid))markers.add('5-'+h.uid+'-init');
  }
  for(const a of mod.assets||[]) {
    if(typeof a.name!=='string'||!target.test(a.name)||!/^Resources\//i.test(a.name))throw Error('asset');
    outputs.add(a.name);
    markers.add(path.basename(a.name)+'-'+digest(a.name.toLowerCase()).slice(0,12));
  }
  if(mod.icons!==undefined) {
    if(!Array.isArray(mod.icons)||!mod.icons.length)throw Error('icons');
    for(const icon of mod.icons){
      const {db,uid,file,sheet:name,frame}=icon;
      if(typeof file!=='string'||!/^icons\/[\w-]+\.png$/i.test(file))throw Error('icon');
      let marker;
      if(db===5){
        const {body,size=60}=icon;
        if(name!==undefined||typeof body!=='string'||!/^[A-Z0-9_]{1,32}$/.test(body)||![60,180].includes(size))throw Error('face');
        if(frame===undefined?typeof uid!=='string'||!/^[A-F0-9]{8}$/.test(uid):uid!==undefined||!Number.isInteger(frame)||frame<0||frame>=44)throw Error('face identity');
        outputs.add('Resources/Bitmaps/FACES/'+body+'.BMP');
        marker=frame===undefined?'npc-'+uid:'face-'+frame;
      }else if(db===1||db===4){
        if(name!==undefined||frame!==undefined||typeof uid!=='string'||!/^[A-F0-9]{8}$/.test(uid))throw Error('icon UID');
        outputs.add(db===1?sheet:'Resources/Bitmaps/ITM000T.BMP');
        marker=(db===1?'portrait-':'item-')+uid;
      }else{
        const symbol=uid!==undefined;
        if(db!==undefined||(symbol?(typeof uid!=='string'||!/^[A-F0-9]{8}$/.test(uid)||frame!==undefined||name==='ITM000'):
           (!Number.isInteger(frame)||frame<0||frame>65535))||
           !(name==='ITM000'||inlineSheets.includes(name)))throw Error('inline icon');
        outputs.add('Resources/Bitmaps/'+name+'T.BMP');
        if(name!=='ITM000')outputs.add('Resources/Bitmaps/'+name+'M.BMP');
        marker='inline-'+name+'-'+(symbol?'uid-'+uid:frame);
      }
      if(markers.has(marker))throw Error('duplicate icon');
      markers.add(marker);
    }
  }
  if(mod.version!==1||!outputs.size||markers.size>4096)throw Error('source');
  return {outputs:[...outputs],markers};
}

// Complete Studio archives use the game tree. Let the regular installer route
// resources first. Generate the same Vortex markers as for standalone sources.
function packageClaims(result,dir,t) {
  const sources=result.instructions.filter(step=>step.type==='copy'&&
    /^Configs[\\/]ZanMerge[\\/][a-z0-9][a-z0-9.-]{0,63}\.json$/i.test(step.destination));
  if(!sources.length||result.instructions.some(step=>step.type==='error'))return result;
  const claims=new Map();
  for(const step of sources) {
    try {
      const file=path.resolve(dir,...step.source.split(/[\\/]/));
      const rel=path.relative(path.resolve(dir),file);
      if(!rel||rel.startsWith('..')||path.isAbsolute(rel)||fs.realpathSync(file).toLowerCase()!==file.toLowerCase())throw Error('path');
      const mod=source(file);
      const id=step.destination.split(/[\\/]/).at(-1).slice(0,-5);
      if(!idPattern.test(id)||(mod.modId!==undefined&&mod.modId!==id))throw Error('id');
      for(const marker of describe(mod).markers)claims.set(marker,id);
    } catch {
      return {instructions:[{type:'error',value:'fatal',source:t('Invalid ZanZarah mod source')+' · '+step.destination}]};
    }
  }
  const instructions=result.instructions.filter(step=>step.type!=='copy'||!/^Configs[\\/]ZanMerge[\\/]Fields[\\/][^\\/]+\.claim$/i.test(step.destination));
  for(const [key,data] of claims)instructions.push({type:'generatefile',destination:folder+'/Fields/'+key+'.claim',data});
  return {...result,instructions};
}

// Only dedicated source archives opt in. Never capture Tools' embedded examples.
function install(files,dir,t) {
  const candidates=files.filter(f=>!/(^|[\\/])(system|resources|data|configs)[\\/]/i.test(f)&&
    /\.(events|zan|zanmod)\.json$/i.test(f));
  if(!candidates.length)return;
  try {
    const file=candidates[0],parts=file.split(/[\\/]/);
    if(candidates.length!==1||parts.some(p=>!p||/:|[. ]$/.test(p)))throw Error('archive');
    const mod=source(path.join(dir,...parts));
    const prefix=parts.slice(0,-1).join('/');
    const icons=new Map();
    for(const {file:rel} of mod.icons||[]){
      const key=(prefix?prefix+'/':'')+rel;
      const matches=files.filter(f=>f.replace(/\\/g,'/')===key);
      if(matches.length!==1)throw Error('missing icon');
      icons.set(matches[0],rel);
    }
    if(files.some(f=>f!==file&&!icons.has(f)&&!/[\\/]$|\.(txt|md)$/i.test(f)))throw Error('archive');
    const id=mod.modId??parts.at(-1).toLowerCase().replace(/\.(events|zan|zanmod)\.json$/,'');
    const release=mod.release??'1.0.0';
    if(typeof id!=='string'||!idPattern.test(id)||!version.test(release))throw Error('id');
    const {markers}=describe(mod);
    const instructions=[
      {type:'copy',source:file,destination:folder+'/'+id+'.json'},
      {type:'attribute',key:'logicalFileName',value:'zanmerge.'+id},
      {type:'attribute',key:'version',value:release},
      {type:'setmodtype',value:'root'},
      {type:'rule',rule:{type:'requires',reference:{fileExpression:'ZanZarah-Modding-Tools-*'}}},
    ];
    for(const [src,rel] of icons)instructions.push({type:'copy',source:src,destination:folder+'/Portraits/'+id+'/'+rel});
    for(const [dep,min] of Object.entries(mod.requires||{})) {
      if(!idPattern.test(dep)||!version.test(min)||dep===id)throw Error('requirement');
      instructions.push({type:'rule',rule:{type:'requires',reference:{logicalFileName:'zanmerge.'+dep,versionMatch:'>='+min}}});
    }
    // Shared filenames expose collisions in Vortex's normal rule editor.
    for(const marker of markers)instructions.push({type:'generatefile',destination:folder+'/Fields/'+marker+'.claim',data:id});
    return {instructions};
  } catch (error) {
    if(error.code==='ERR_ENCODING_INVALID_ENCODED_DATA')return {instructions:[{type:'error',value:'fatal',source:t('Save the patch source as UTF-8.')} ]};
    return {instructions:[{type:'error',value:'fatal',source:t('Use one valid ZanZarah patch source per archive.')} ]};
  }
}

// Retail Steam DATA_0.PAK uses offsets relative to the end of the directory + 4.
function packedSheet(root,rel=sheet){
  if(!/^Resources\/Bitmaps\/[A-Z][A-Z0-9_]{1,30}\.BMP$/.test(rel)&&!atlas(rel))throw Error('Invalid atlas');
  const fd=fs.openSync(path.join(root,'Resources/DATA_0.PAK'),'r');
  try {
    const header=Buffer.alloc(4*1024*1024);
    const n=fs.readSync(fd,header,0,header.length,0);
    let at=8,offset,size;
    const count=header.readUInt32LE(4);
    if(header.readUInt32LE(0)!==0||count>100000)throw Error('Invalid DATA_0.PAK');
    for(let i=0;i<count;i++){
      const len=header.readUInt32LE(at);at+=4;
      if(len>1024||at+len+8>n)throw Error('Invalid DATA_0.PAK directory');
      if(header.toString('ascii',at,at+len).replace(/\\/g,'/').toLowerCase()==='../'+rel.toLowerCase()){
        offset=header.readUInt32LE(at+len);size=header.readUInt32LE(at+len+4)-8;
      }
      at+=len+8;
    }
    if(!(size>0&&size<=33554432))throw Error('Missing '+rel);
    const data=Buffer.alloc(size);
    if(fs.readSync(fd,data,0,size,at+4+offset)!==size)throw Error('Incomplete '+rel);
    return data;
  } finally {fs.closeSync(fd);}
}

function registryPath(staging,profileId){
  if(!profileId||!/^[\w-]+$/.test(profileId))throw Error('Missing Vortex profile');
  return path.resolve(staging,'..','ZanFairyIds',gameId,profileId+'.json');
}
function blockedMessage(staging,profileId,issue,t){
  if(!issue.uid)return t('Slot {{slot}} blocked. Check the save and fairy database.',issue);
  try{
    const owner=source(registryPath(staging,profileId)).records.find(r=>r.uid===issue.uid&&r.number===Number(issue.saved));
    if(owner&&idPattern.test(owner.modId))return t('Slot {{slot}} blocked. Restore {{mod}} for fairy {{uid}} and deploy again.',{...issue,mod:owner.modId});
  }catch{ /* Older saves and campaigns may have no reservations. */ }
  return t('Slot {{slot}} blocked. Fairy {{uid}} needs card {{saved}}. Restore the matching campaign or mods.',issue);
}
function uidIssue(error,t){
  const messages=[
    ['Missing resource','Missing UID reference. Enable the owning mod or check the reference.'],
    ['Reserved UID','A mod uses a reserved UID. Update the conflicting mod. Saved IDs are unchanged.'],
    ['UID collision','A saved UID conflicts with the base. Check the game version and profile.'],
    ['Duplicate or foreign creation','Two declarations claim the same resource or use the wrong owner. Check the mod IDs.'],
    ['Invalid resource','Check the resource owner, type and local ID.'],
    ['Invalid UID registry','Cannot read UID reservations. Restore the profile registry from backup.'],
    ['Invalid resource owner','Check the mod ID and resource format version.'],
  ];
  const match=messages.find(([prefix])=>error===prefix||error.startsWith(prefix+' '));
  return match?[t(match[1]),error.slice(match[0].length).trim()].filter(Boolean).join(' · '):null;
}
function compile(sorted,staging,root,deployed,t,profileId,report=()=>{}) {
  const mods=sorted.filter(m=>m.type==='root'&&m.installationPath).map(m=>{
    const dir=path.resolve(staging,m.installationPath);
    if(path.dirname(dir).toLowerCase()!==path.resolve(staging).toLowerCase())throw Error('Invalid staging path');
    const excluded=new Set((m.fileOverrides||[]).map(f=>path.resolve(f).toLowerCase()));
    return {dir,allows:rel=>!excluded.has(path.resolve(root,rel).toLowerCase())};
  });
  const locate=rel=>mods.findLast(m=>m.allows(rel)&&fs.existsSync(path.join(m.dir,rel)));
  const tools=locate(bundle);
  const code=tools&&bytes(path.join(tools.dir,bundle),262144);
  const rendered=code&&[transformationBuild,campaignBuild,scopedBuild,renderedTextBuild].includes(digest(code));
  const faces=rendered||code&&digest(code)==='6cd1504ce75a8e6d9d38d0900ebf016206aa7772e7aae55c58c88f5fb51d35f2';
  const spatial=faces||(code&&digest(code)===spatialBuild);
  const inline=spatial||(code&&digest(code)===iconBuild);
  const legacy=code&&digest(code)===previous;
  const records=code&&digest(code)===recordsOnly;
  const scenes=code&&digest(code)===scenesOnly;
  const saveRules=code&&digest(code)===saveRulesOnly;
  if(!code||(!inline&&!legacy&&!records&&!scenes&&!saveRules&&digest(code)!==linkedQuests&&digest(code)!==mixedTables&&digest(code)!==approved&&digest(code)!==portraitBuild&&digest(code)!==modelBuild))throw Error(t('Enable the matching ZanZarah Modding Tools for automatic merging.'));
  // Only compile the verified bytes. Never require third-party files from staging.
  const engine={exports:{}};
  require('node:vm').compileFunction(code.toString('utf8'),['require','module','__dirname'])(require,engine,__dirname);
  const entries=[];
  const textParts=[];
  const texts=[];
  for(const m of mods) {
    const dir=path.join(m.dir,folder);
    if(!fs.existsSync(dir))continue;
    for(const name of fs.readdirSync(dir).sort()) {
      if(!/^[a-z0-9][a-z0-9.-]{0,63}\.json$/i.test(name))continue;
      const mod=source(path.join(dir,name));
      if(saveRules&&mod.handlers?.some(h=>h.quest?.defeat))throw Error(t('Enable the matching ZanZarah Modding Tools for automatic merging.'));
      if((legacy||records||scenes)&&(mod.state||mod.handlers?.some(h=>h.quest!==undefined||h.when!==undefined)))throw Error(t('Enable the matching ZanZarah Modding Tools for automatic merging.'));
      if((legacy&&mod.database?.add!==undefined)||((legacy||records)&&(mod.scenes||mod.database?.sequence)))throw Error(t('Enable the matching ZanZarah Modding Tools for automatic merging.'));
      if(!spatial&&mod.scenes?.some(s=>s.objects?.length))throw Error(t('Enable the matching ZanZarah Modding Tools for automatic merging.'));
      if(!inline&&mod.scenes?.some(s=>s.models?.length)&&digest(code)!==modelBuild)throw Error(t('Scene model edits require Modding Foundation 1.8.34 or later.'));
      if(mod.identityVersion!==undefined&&![transformationBuild,campaignBuild,scopedBuild].includes(digest(code)))throw Error(t('Enable the matching ZanZarah Modding Tools for automatic merging.'));
      if(mod.identityVersion!==undefined&&mod.modId!==name.slice(0,-5))throw Error("Resource owner mismatch");
      describe(mod);
      if(mod.renderedText){
        if(!rendered)throw Error(t('Enable the matching ZanZarah Modding Tools for automatic merging.'));
        texts.push(mod);
        continue;
      }
      if(!faces&&mod.icons?.some(icon=>icon.db===5))throw Error(t('Enable the matching ZanZarah Modding Tools for automatic merging.'));
      if(!inline&&mod.icons?.some(icon=>icon.db!==1))throw Error(t('Enable the matching ZanZarah Modding Tools for automatic merging.'));
      const id=name.slice(0,-5);
      if(mod.icons&&mod.modId!==undefined&&mod.modId!==id)throw Error('Portrait owner mismatch');
      entries.push({name,mod:{...mod,modId:mod.modId??id},dir:path.join(dir,'Portraits',id)});
    }
  }
  function readBase(rel) {
    if(/^Resources\/Models\/actorsex\/[A-Z0-9_]+\.aed$/.test(rel)){
      const source=locate(rel);
      const file=path.join(source?source.dir:root,rel);
      if(!source&&deployed.has(path.normalize(rel).toLowerCase()))return;
      return fs.existsSync(file)?bytes(file,1048576):undefined;
    }
    const world=rel.startsWith('Resources/Worlds/')&&rel.endsWith('.scn')&&sceneName.test(rel.slice(17,-4));
    if(!world&&!atlas(rel)&&!target.test(rel))throw Error('Invalid merge target');
    const replacement=locate(rel);
    const file=path.join(root,rel);
    const backup=file+'.vortex_backup';
    const base=replacement?path.join(replacement.dir,rel):fs.existsSync(backup)?backup:file;
    if(atlas(rel)&&base===file&&(deployed.has(path.normalize(rel).toLowerCase())||!fs.existsSync(file)))return packedSheet(root,rel);
    if(base===file&&deployed.has(path.normalize(rel).toLowerCase()))throw Error(t('Missing original game file')+' Р вЂ™Р’В· '+rel);
    return bytes(base,33554432);
  }
  const inputs=[...entries.map(e=>e.mod),...texts];
  let assignments,diagnostics;
  if(inputs.some(m=>m.identityVersion!==undefined)||profileId&&inputs.some(m=>m.database?.add?.length)){
    const file=registryPath(staging,profileId).replace(/\.json$/,'.resources.json');
    const previous=fs.existsSync(file)?source(file):undefined;
    const result=require('./resource-ids').plan(inputs,readBase,previous);
    diagnostics=result.diagnostics;
    entries.forEach((e,i)=>{e.mod=result.mods[i];});
    texts.splice(0,texts.length,...result.mods.slice(entries.length));
    if(JSON.stringify(previous)!==JSON.stringify(result.registry))assignments={file,data:JSON.stringify(result.registry)};
  }
  for(const mod of texts)textParts.push(mod.renderedText);
  function finish(files){
    if(textParts.length)files[renderPlan]=engine.exports.mergeRenderedText(textParts);
    if(assignments){
      const {file,data}=assignments;
      fs.mkdirSync(path.dirname(file),{recursive:true});
      const tmp=file+'.'+crypto.randomUUID()+'.tmp';
      try{
        fs.writeFileSync(tmp,data,{flag:'wx'});
        fs.renameSync(tmp,file);
      }finally{fs.rmSync(tmp,{force:true});}
    }
    if(diagnostics)report(diagnostics);
    return files;
  }
  if(!entries.length)return finish({});
  if(!entries.some(e=>e.mod.icons))return finish(engine.exports.merge(root,entries,readBase).files);
  if(!engine.exports.compileProfile)throw Error(t('Fairy portraits require Modding Foundation 1.8.32 or later.'));
  const registry=registryPath(staging,profileId);
  const directory=path.dirname(registry);
  const before=fs.existsSync(registry)?source(registry):undefined;
  const result=engine.exports.compileProfile(root,entries,readBase,before);
  if((result.mapping.records.length||result.mapping.items?.records.length)&&JSON.stringify(result.mapping)!==JSON.stringify(before)){
    fs.mkdirSync(directory,{recursive:true});
    const tmp=registry+'.'+crypto.randomUUID()+'.tmp';
    try{
      fs.writeFileSync(tmp,JSON.stringify(result.mapping),{flag:'wx'});
      fs.renameSync(tmp,registry);
    }finally{fs.rmSync(tmp,{force:true});}
  }
  return finish(result.files);
}

function register(context,selectors,util,t,log=()=>{}) {
  const {api}=context;
  let profileId,session;
  const errorId=id=>'zan-merge-'+id;
  context.once(()=>{
    api.onAsync('will-deploy',async id=>{profileId=id;});
    api.onAsync('did-deploy',async id=>{
      if(api.getState().persistent.profiles[id]?.gameId===gameId)api.dismissNotification(errorId(id));
    });
  });
  context.registerMerge((game,discovery)=>{
    if(game.id!==gameId)return;
    const state=api.getState();
    const staging=selectors.installPathForGame(state,gameId);
    const root=discovery.path;
    const profile=state.persistent.profiles[profileId]||selectors.activeProfile(state);
    const enabled=Object.values(state.persistent.mods[gameId]||{}).filter(m=>profile?.modState?.[m.id]?.enabled);
    session={root,staging,enabled,profileId:profile?.id,deployed:new Set(),outputs:[]};
    return {
      filter(file) {
        const rel=path.relative(staging,file).split(path.sep).slice(1).join('/');
        if(/^Configs\/ZanMerge\/Portraits\/[\w.-]+\/icons\/[\w-]+\.png$/i.test(rel)){
          const id=rel.split('/')[3];
          if(!idPattern.test(id))throw Error('Invalid icon owner');
          const owner=source(path.resolve(path.dirname(file),'../../../'+id+'.json'));
          session.outputs=describe(owner).outputs.filter(atlas);
          return true;
        }
        if(/^Configs\/ZanMerge\/Fields\/[^/]+\.claim$/i.test(rel)){session.outputs=[];return true;}
        if(!/^Configs\/ZanMerge\/[a-z0-9][a-z0-9.-]{0,63}\.json$/i.test(rel))return false;
        session.outputs=describe(source(file)).outputs;
        return true;
      },
      baseFiles(previous=[]) {
        session.deployed=new Set(previous.map(f=>path.normalize(f.relPath).toLowerCase()));
        // Use the backup as input to avoid copying an old deployed symlink.
        return session.outputs.map(out=>({in:path.join(root,out)+'.vortex_backup',out:path.normalize(out)}));
      },
    };
  },async (file,out)=>{
    const s=session;
    if(!s.outputs.length)return;
    try {
      if(!s.files) {
        const sorted=await util.sortMods(gameId,s.enabled,api);
        s.files=compile(sorted,s.staging,s.root,s.deployed,t,s.profileId,summary=>{
          log('info','ZanZarah UID assignments',{profileId:s.profileId,...summary});
        });
      }
      for(const name of s.outputs) {
        const key=Object.keys(s.files).find(rel=>rel.toLowerCase()===name.toLowerCase());
        const data=s.files[key];
        if(!data)throw Error(t('No merged output')+' Р вЂ™Р’В· '+name);
        const dest=path.join(out,key);
        await fs.promises.mkdir(path.dirname(dest),{recursive:true});
        await fs.promises.writeFile(dest,data);
      }
    } catch(err) {
      const invalid=/^(\d-[A-F0-9]{8}-\w+) Unsupported character (U\+[A-F0-9]+) for (windows-125[12])$/.exec(err.message);
      const issue=uidIssue(err.message||'',t);
      if(issue)log('error','ZanZarah UID conflict',{profileId:s.profileId,detail:err.message});
      const detail=issue||(invalid?t('Character cannot be saved in the selected encoding.')+' '+invalid.slice(1).join(' '):err.message);
      api.sendNotification({id:errorId(s.profileId),type:'error',message:t('ZanZarah merge failed')+' Р вЂ™Р’В· '+detail});
      throw err;
    }
  },'root');
}
// The generated images are local derivatives, never edits to a Vortex
// hardlink. Keep ownership outside the game and staging tree.
function syncRendered(root,staging,purge=false){
  const key=digest(path.resolve(root).toLowerCase());
  const cache=path.resolve(staging,'..','ZanRendered',key);
  const output=name=>path.join(root,'Resources','Bitmaps',name+'.BMP');
  const pending=new Map();
  const plan=path.join(root,renderPlan);
  // Vortex can link game inputs to staging. Never follow links when writing.
  function deployedBytes(file,limit){
    if(!fs.lstatSync(file).isSymbolicLink())return bytes(file,limit);
    const resolved=fs.realpathSync(file);
    const rel=path.relative(fs.realpathSync(staging),resolved);
    if(path.isAbsolute(rel)||rel==='..'||rel.startsWith('..'+path.sep))throw Error(path.basename(file));
    return bytes(resolved,limit);
  }
  if(!purge&&fs.existsSync(plan)){
    const code=deployedBytes(path.join(root,bundle),262144);
    if(![transformationBuild,campaignBuild,scopedBuild,renderedTextBuild].includes(digest(code)))throw Error('ZanMerge.cjs');
    const engine={exports:{}};
    require('node:vm').compileFunction(code.toString('utf8'),['require','module','__dirname'])(require,engine,__dirname);
    const exe=bytes(path.join(root,'System','zanthp.exe'),64*1024*1024);
    engine.exports.renderProfile(deployedBytes(plan,16*1024*1024),exe,name=>{
      const template=path.join(root,'Configs','Localization','Templates',name+'.BMP');
      return fs.existsSync(template)?deployedBytes(template,33554432):packedSheet(root,'Resources/Bitmaps/'+name+'.BMP');
    },(name,data)=>pending.set(name,data),rel=>{
      if(rel==='Configs/Localization/zh-hans/codes.json')return deployedBytes(path.join(root,rel),131072);
      if(/^Resources\/Bitmaps\/C[HS][0-3]0[01][0-9][TM]\.BMP$/.test(rel)){
        const page=path.join(root,rel);
        return fs.existsSync(page)?deployedBytes(page,2097152):null;
      }
      if(rel==='Resources/Bitmaps/ZUI2.json'){
        // Legacy renderer API expects a single in-memory index. Font packs
        // remain independent of UI artwork in staging and in the game.
        const rows=[];
        for(const name of ['ZFonts','RFonts','UFonts','ZUI2']){
          const file=path.join(root,'Resources','Bitmaps',name+'.json');
          if(!fs.existsSync(file))continue;
          const part=JSON.parse(deployedBytes(file,100000).toString('utf8'));
          if(Array.isArray(part))rows.push(...part.filter(a=>a&&/^FNT00[0-3]$/.test(a.name)));
        }
        return Buffer.from(JSON.stringify(rows));
      }
      if(/^Resources\/Bitmaps\/[ZRU]FN00[0-3][TM]\.BMP$/.test(rel)){
        const optional=path.join(root,rel);
        return fs.existsSync(optional)?deployedBytes(optional,rel.endsWith('.json')?100000:16777216):null;
      }
      if(!['Data/_fb0x01.fbs','Data/_fb0x04.fbs','Resources/Bitmaps/WIZ000T.BMP','Resources/Bitmaps/ITM000T.BMP'].includes(rel)&&!/^Resources\/Bitmaps\/FNT00[0-3][TM]\.BMP$/.test(rel))throw Error('Invalid artwork input');
      const file=path.join(root,rel);
      return fs.existsSync(file)?deployedBytes(file,33554432):packedSheet(root,rel);
    });
  }
  if(!pending.size&&!fs.existsSync(cache))return false;
  fs.mkdirSync(cache,{recursive:true});
  let changed=false;
  for(const entry of fs.readdirSync(cache)){
    if(!/^[A-Z][A-Z0-9_]{1,30}\.sha256$/.test(entry))continue;
    const name=entry.slice(0,-7),file=output(name),stamp=path.join(cache,entry);
    const previous=bytes(stamp,64).toString('ascii');
    if(fs.existsSync(file)){
      const stat=fs.lstatSync(file);
      if(stat.isFile()&&stat.nlink===1&&stat.size<=33554432&&digest(bytes(file,33554432))===previous){
        if(pending.has(name)&&digest(pending.get(name))===previous){pending.delete(name);continue;}
        fs.unlinkSync(file);
        changed=true;
      }
    }
    fs.unlinkSync(stamp);
  }
  for(const [name,data] of pending){
    const file=output(name);
    if(fs.existsSync(file))continue; // An explicit artwork replacement wins.
    fs.mkdirSync(path.dirname(file),{recursive:true});
    fs.writeFileSync(file,data,{flag:'wx'});
    fs.writeFileSync(path.join(cache,name+'.sha256'),digest(data),{flag:'wx'});
    changed=true;
  }
  return changed;
}

module.exports={packageClaims,uidIssue,syncRendered,register,install,describe,compile,packedSheet,blockedMessage};
