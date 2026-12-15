'use strict';
const fs = require('node:fs/promises');
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const { SaveGameAdapter } = require('./save-game-adapter');
const { publishSaveFile, cleanSaveStaging } = require('./save-file-transaction');
const { parse, formatProgress, formatUnit } = require('./progress');
const id = 'zanzarahthehiddenportal';
const slot = /^_\d{4}\.dat$/i;
const magic = Buffer.from('0800000046756e6174696373','hex');
const settings = dir => path.join(dir, id + '-save-locations.json');
const key = dir => path.resolve(dir).toLowerCase();
const invalid = 'Expected a ZanZarah _0000.dat style save with a Funatics header.';

async function locations(dir, root) {
  try {
    const { hidden, extra } = JSON.parse(await fs.readFile(settings(dir), 'utf8'));
    return [...(hidden ? [] : [root]), ...extra.filter(p => path.isAbsolute(p) && key(p) !== key(root))];
  } catch (e) {
    if (e.code === 'ENOENT') return [root];
    throw e;
  }
}
async function persist(dir, root, paths) {
  const extra = paths.filter(p => key(p) !== key(root));
  await fs.writeFile(settings(dir), JSON.stringify({ hidden: extra.length === paths.length, extra }));
}

async function header(file) {
  const stat = await fs.lstat(file);
  if (!stat.isFile() || stat.size < 64 || stat.size > 64 * 1024 * 1024) return;
  const handle = await fs.open(file, 'r');
  try {
    const buf = Buffer.alloc(512);
    const { bytesRead } = await handle.read(buf, 0, buf.length, 0);
    if (bytesRead >= 64 && buf.subarray(0,12).equals(magic)) return buf.subarray(0,bytesRead);
  } finally { await handle.close(); }
}

async function verified(file) {
  if (!slot.test(path.basename(file)) || !await header(file)) throw Error(invalid);
  return fs.readFile(file);
}
async function existing(file) {
  try { return await verified(file); }
  catch (e) { if (e.code !== 'ENOENT') throw e; }
}
const equal = (a,b) => a === b || (a !== undefined && b !== undefined && a.equals(b));

const state = require('./state-data');
const changed = 'A save changed. Refresh and try again.';
const extensions=['.dat','.zpos','.zmod'];
const sibling=(file,index)=>index?file.slice(0,-4)+extensions[index]:file;
async function member(file,index) {
  if(!index)return existing(file);
  try {
    const stat=await fs.lstat(file);
    if(!stat.isFile()||stat.size>1048576)throw Error('Invalid ZanZarah mod state.');
    return await fs.readFile(file);
  } catch(e){if(e.code!=='ENOENT')throw e;}
}
async function group(file,strict=true){
  const files=await Promise.all(extensions.map((_,i)=>member(sibling(file,i),i)));
  for(const i of [1,2]){
    if(!files[i])continue;
    try{
      if(!files[0]||(i===1&&!state.position(files[i],files[0])))throw Error('Invalid ZanZarah mod state.');
      if(i===2)state.inspect(files[i],files[0]);
    }catch(error){if(strict)throw error;files[i]=undefined;}
  }
  return files;
}
const matches=(a,b)=>a.every((data,i)=>equal(data,b[i]));
class Saves extends SaveGameAdapter {
  constructor(root, checkClosed, store) {
    super();
    this.root = root;
    this.store = store;
    this.checkClosed = checkClosed;
  }
  getSaveRoot() {
    const root = this.root();
    if (!root) throw Error('Discover ZanZarah in Vortex first.');
    return path.join(root, 'Save');
  }
  getProfileSavePath(dir, profile) {
    if (typeof profile !== 'string' || !/^[\w-]+$/.test(profile)) throw Error('Invalid profile ID.');
    return path.join(dir, id + '-save-profiles', profile);
  }
  async liveStore(root) {
    const store = this.store?.()?.toLowerCase();
    if (store === 'steam') return 'Steam';
    if (store && !['manual','unknown'].includes(store)) return;
    // Manual discovery can lack a store. Check the owning Steam library and app.
    const game = path.dirname(root);
    const common = path.dirname(game);
    if (path.basename(common).toLowerCase() !== 'common') return;
    try {
      const file = path.join(path.dirname(common),'appmanifest_384570.acf');
      const manifest = await fs.readFile(file, 'utf8');
      const folder = /"installdir"\s+"([^"]+)"/i.exec(manifest)?.[1];
      if (/"appid"\s+"384570"/i.test(manifest) && folder?.toLowerCase() === path.basename(game).toLowerCase())
        return 'Steam';
    } catch { /* Missing or unreadable Steam metadata leaves the source local. */ }
  }
  async listManagedAccounts(dir, root) {
    const sourceName = await this.liveStore(root);
    return (await locations(dir,root)).map(folder => ({
      path:folder, label:key(folder) === key(root) ? 'ZanZarah · Save' : folder,
      sourceName:key(folder) === key(root) ? sourceName : undefined,
      direct:true, versionId:'pc', localPlayer:key(folder) === key(root),
    }));
  }
  async addManagedAccount(dir, root, folder) {
    if (!(await fs.stat(folder)).isDirectory()) throw Error('Choose a save folder.');
    const paths = await locations(dir, root);
    if (!paths.some(p => key(p) === key(folder))) paths.push(path.resolve(folder));
    await persist(dir,root,paths);
    return (await this.listManagedAccounts(dir,root)).find(a => key(a.path) === key(folder));
  }
  async forgetManagedAccount(dir, root, folder) {
    await persist(dir,root,(await locations(dir,root)).filter(p => key(p) !== key(folder)));
  }
  getSaveVersion() { return 'pc'; }
  async identifySaves(folder, entries) {
    const units = [];
    for (const entry of entries) {
      const { name } = entry;
      if (entry.isFile() && slot.test(name) && await header(path.join(folder,name))) {
        const files=await group(path.join(folder,name),false);
        if(files[0])units.push({name,members:files.map((data,i)=>data&&sibling(name,i)).filter(Boolean),slotName:name.toLowerCase()});
      }
    }
    return units;
  }
  async readProgress(file) {
    const b = await header(file);
    if (!b) return;
    // Limit inventory parsing for unusually large or malformed imports.
    if ((await fs.stat(file)).size > 8 * 1024 * 1024) return parse(b);
    return parse(await fs.readFile(file));
  }
  async listProfileSaves(folder) {
    return (await this.collectSaveFiles(folder)).map(save => ({
      ...save, snapshotId:path.basename(save.root), snapshotTime:save.modified,
    }));
  }
  async copyUniqueSaves(items, destination) {
    for (const item of items) {
      if (!slot.test(item.name) || item.name !== path.basename(item.path) || !await header(item.path)) throw Error(invalid);
    }
    const checked=[];
    for(const item of items){
      const files=await group(item.path);
      if(!files[0])throw Error(changed);
      checked.push({...item,root:path.dirname(item.path),members:files.map((data,i)=>data&&sibling(item.name,i)).filter(Boolean),
        size:files.reduce((sum,data)=>sum+(data?.length||0),0)});
    }
    return super.copyUniqueSaves(checked, destination);
  }
  planSaveCopies(items) {
    return items.map(item => ({ ...item, destinationFolder:randomUUID() }));
  }
  async planLiveRestore(saves, destination) {
    const names = new Set(), plans = [];
    for (const save of saves) {
      const targetName = save.name.toLowerCase();
      if (!slot.test(targetName)) throw Error(invalid);
      if (names.has(targetName)) throw Error('Select only one backup per slot.');
      names.add(targetName);
      const incoming=await group(save.path);
      if(!incoming[0])throw Error(changed);
      plans.push({save,targetName,incoming,previous:await group(path.join(destination,targetName))});
    }
    return plans;
  }
  async restoreLiveSaves(plans, destination, backupDirectory) {
    await this.checkClosed();
    await fs.mkdir(destination,{recursive:true});
    const stage = await fs.mkdtemp(path.join(destination,'.vortex-'));
    const planned = [], applied = [];
    let cleanupWarnings;
    try {
      const backup=path.join(stage,'backup');
      await fs.mkdir(backup);
      for(const p of plans){
        if(!slot.test(p.targetName))throw Error(invalid);
        const target=path.join(destination,p.targetName);
        if(!matches(await group(target),p.previous)||!matches(await group(p.save.path),p.incoming))throw Error(changed);
        if(matches(p.previous,p.incoming))continue;
        planned.push({...p,target});
        for(const i of [0,1,2]){
          const name=sibling(p.targetName,i);
          if(p.previous[i])await fs.writeFile(path.join(backup,name),p.previous[i],{flag:'wx'});
          if(p.incoming[i])await fs.writeFile(path.join(stage,name),p.incoming[i],{flag:'wx'});
        }
      }
      if(planned.some(p=>p.previous[0]))await this.copyUniqueSaves(await this.listSaves(backup),backupDirectory);
      await this.checkClosed();
      for(const p of planned){
        if(!matches(await group(p.target),p.previous))throw Error(changed);
        // Publish the primary last. Older saves can have no companions.
        for(const i of [1,2,0]){
          const previous=p.previous[i],incoming=p.incoming[i];
          if(equal(previous,incoming))continue;
          const name=sibling(p.targetName,i),target=sibling(p.target,i),source=path.join(stage,name);
          if(!equal(await member(target,i),previous))throw Error(changed);
          if(!incoming)await fs.unlink(target);
          else if(previous)await fs.rename(source,target);
          else await publishSaveFile(source,target);
          applied.push({target,name,previous,incoming,i});
        }
      }
    } catch (error) {
      for(const p of applied.reverse()){
        if(!equal(await member(p.target,p.i),p.incoming))continue;
        if(p.previous)await fs.rename(path.join(stage,'backup',p.name),p.target);
        else await fs.unlink(p.target);
      }
      throw error;
    } finally { cleanupWarnings = await cleanSaveStaging([stage]); }
    return { planned, duplicates:plans.length-planned.length, cleanupWarnings };
  }
}

module.exports = (root, checkClosed, store) => ({
  gameId:id, gameName:'ZanZarah', executable:'zanthp.exe', pageId:id+'-savegames',
  menuTitle:'Save Games', pageTitle:'Save Games', liveSourceName:'Game folder',
  saveExtension:'.dat', importExtensions:['dat','zip','7z','rar'],
  description:'Browse local saves, Vortex profile backups and installed save packs.',
  addLocationTitle:'Add a ZanZarah save folder', noLocationsMessage:'Add a folder to restore ZanZarah saves.',
  versions:[{id:'pc',folder:'',label:'PC'}], defaultVersionId:'pc',
  adapter:new Saves(root,checkClosed,store), formatProgress, formatUnit,
  formatProgressDetails:(p,t) => formatProgress(p,t,true),
});
