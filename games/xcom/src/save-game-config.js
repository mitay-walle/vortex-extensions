'use strict';
const fs = require('node:fs/promises');
const path = require('node:path');
const { SaveGameAdapter } = require('./save-game-adapter');
const versions = [
  {id:'eu', label:'Enemy Unknown', folder:'XCOM - Enemy Unknown'},
  {id:'ew', label:'Enemy Within', folder:'XCOM - Enemy Within'},
  {id:'lw', label:'Long War', folder:'XCOM Long War'},
];
const settings = dir => path.join(dir,'xcom-save-locations.json');
const key = folder => path.resolve(folder).toLowerCase();
class Saves extends SaveGameAdapter {
  getSaveRoot() { return path.join(require('vortex-api').util.getVortexPath('documents'),'My Games'); }
  getProfileSavePath(dir,id) {
    if (typeof id !== 'string' || !/^[\w-]+$/.test(id)) throw Error('Invalid profile');
    return path.join(dir,'xcom-save-profiles',id);
  }
  identifySaves(folder,entries) {
    return entries.filter(e=>e.isFile() && /^(?:save\d+|.+\.(sav|save|xcomsave))$/i.test(e.name))
      .map(({name})=>({name,members:[name]}));
  }
  getSaveVersion(save) {
    return versions.find(v=>save.path.split(path.sep).some(p=>p.toLowerCase()===v.folder.toLowerCase()))?.id;
  }
  async listManagedAccounts(dir,root) {
    try { return JSON.parse(await fs.readFile(settings(dir),'utf8')); }
    catch (e) { if(e.code!=='ENOENT') throw e; }
    return versions.map(v=>({path:path.join(root,v.folder,'XComGame','SaveData'),
      label:v.label,direct:true,versionId:v.id,localPlayer:true}));
  }
  async addManagedAccount(dir,root,folder,versionId) {
    if (!versions.some(v=>v.id===versionId) || !(await fs.stat(folder)).isDirectory()) throw Error('Choose a save folder and edition.');
    const list=await this.listManagedAccounts(dir,root);
    const existing=list.find(a=>key(a.path)===key(folder));
    if(existing) return existing;
    const entry={path:folder,label:folder,direct:true,versionId};
    await fs.writeFile(settings(dir),JSON.stringify([...list,entry]));
    return entry;
  }
  async forgetManagedAccount(dir,root,folder) {
    const list=await this.listManagedAccounts(dir,root);
    await fs.writeFile(settings(dir),JSON.stringify(list.filter(a=>key(a.path)!==key(folder))));
  }
}
module.exports={
  gameId:'xcom',gameName:'XCOM',executable:'XComGame.exe',menuTitle:'Save Games',pageTitle:'Save Games',
  liveSourceName:'Documents',importExtensions:['sav','save','xcomsave','zip','7z','rar','*'],
  description:'Browse live slots, profile backups and installed saves. Use Import XCOM save on the Mods page to copy a free slot into the game. Campaign progress is unavailable.',
  addLocationTitle:'Add an XCOM SaveData folder',noLocationsMessage:'Choose an XCOM SaveData folder.',
  versions,adapter:new Saves(),
};
