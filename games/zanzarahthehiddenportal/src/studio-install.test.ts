import {afterEach,beforeEach,expect,it,vi} from 'vitest';
import {createRequire} from 'node:module';
import {mkdir,mkdtemp,rm,writeFile,readFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';

const local=createRequire(import.meta.url);
const {ensure,install}=local('./studio-install.js');
const game='zanzarahthehiddenportal',id='zanzarah-studio-portable';
const actions={addDiscoveredTool:vi.fn((...args)=>({args}))};
const api={store:{dispatch:vi.fn()},sendNotification:vi.fn()};
let base:string,dir:string;
beforeEach(async()=>{
  base=await mkdtemp(join(tmpdir(),'zan-portable-'));
  dir=join(base,'ZanZarah','Studio');
  vi.stubEnv('LOCALAPPDATA',base);
  vi.spyOn(local('./reshade.js'),'fetchBytes').mockResolvedValue(Buffer.from('invalid'));
});
afterEach(async()=>{
  vi.restoreAllMocks();
  vi.clearAllMocks();
  vi.unstubAllEnvs();
  await rm(base,{recursive:true,force:true});
});
async function portable(){
  await mkdir(join(dir,'runtime','IDE'),{recursive:true});
  for(const file of ['Studio.exe','runtime/node.exe','runtime/IDE/studio.cjs'])
    await writeFile(join(dir,file),'newer');
}
it.each([
  {[id]:{hidden:true}},
  {random:{name:'ZanZarah Studio Portable',path:'E:/Portable/Studio.exe'}},
  {random:{custom:true,name:'Editor',path:'E:/Work Folder/STUDIO.EXE'}},
])('preserves existing tools without downloads or updates',async tools=>{
  await ensure(api,actions,game,{path:'G:/Game',tools},String);
  expect(local('./reshade.js').fetchBytes).not.toHaveBeenCalled();
  expect(api.store.dispatch).not.toHaveBeenCalled();
  expect(api.sendNotification).not.toHaveBeenCalled();
});
it('registers once alongside the hidden built-in shortcut and keeps newer files',async()=>{
  await portable();
  const discovery={path:'G:/Game With Spaces',tools:{'zanzarah-studio':{hidden:true,path:'System/Studio/Studio.exe'}}};
  await Promise.all([1,2].map(()=>ensure(api,actions,game,discovery,String)));
  expect(actions.addDiscoveredTool).toHaveBeenCalledWith(game,id,expect.objectContaining({
    id,custom:true,hidden:false,path:join(dir,'Studio.exe'),workingDirectory:dir,
    parameters:['--game',discovery.path],requiredFiles:[],executable:null,environment:{},
  }),true);
  expect(api.store.dispatch).toHaveBeenCalledTimes(1);
  expect(await readFile(join(dir,'Studio.exe'),'utf8')).toBe('newer');
  expect(local('./reshade.js').fetchBytes).not.toHaveBeenCalled();
});
it('rechecks live Vortex state before dispatch',async()=>{
  await portable();
  const discovery={path:'G:/Game',tools:{}};
  const state={settings:{gameMode:{discovered:{[game]:discovery}}}};
  const task=ensure({...api,getState:()=>state},actions,game,discovery,String);
  state.settings.gameMode.discovered[game]={...discovery,tools:{new:{custom:true,path:'E:/Studio.exe'}}};
  await task;
  expect(api.store.dispatch).not.toHaveBeenCalled();
});
it('rejects invalid archives and preserves partial folders',async()=>{
  await ensure(api,actions,game,{path:'G:/Game'},String);
  expect(api.store.dispatch).not.toHaveBeenCalled();
  expect(api.sendNotification).toHaveBeenCalledWith(expect.objectContaining({message:expect.stringContaining('checksum')}));
  await mkdir(dir,{recursive:true});
  const fetch=vi.fn();
  await expect(install(join(base,'ZanZarah'),fetch)).rejects.toThrow('Incomplete');
  expect(fetch).not.toHaveBeenCalled();
});
