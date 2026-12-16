import {it,expect,vi,afterEach} from 'vitest';
import {createRequire} from 'node:module';
import {mkdtemp,writeFile,mkdir,rm,readdir,readFile} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
const {scan,register,packages,packageName,assets}=createRequire(import.meta.url)('./reshade.js');
it('keeps graphics packages independent and names shader sets consistently',()=>{
  const groups=packages(assets);
  expect(groups.map((group:unknown[])=>group.length)).toEqual([2,1,7]);
  expect(groups.map(packageName)).toEqual(['ZanZarah-dgVoodoo2-2.87.6',
    'ZanZarah-ReShade-Runtime-6.9.0',expect.stringMatching(/^ZanZarah-ReShade-Shaders-/)]);
  expect(packageName(groups[2])).toBe(packageName([...groups[2]].reverse()));
});
let root:string;
async function setup() {
  root=await mkdtemp(join(tmpdir(),'zan-effects-'));
  const sys=join(root,'System');
  await mkdir(sys);
  return sys;
}
afterEach(async()=>{if(root)await rm(root,{force:true,recursive:true});});
it('bootstraps on activation without a prompt and respects a disabled wrapper',async()=>{
  const sys=await setup();
  const gameId='zanzarahthehiddenportal';
  const mods:Record<string,{id:string}>={};
  const api={getState:()=>({persistent:{mods:{[gameId]:mods}}}),sendNotification:vi.fn(),showDialog:vi.fn()};
  const closed=vi.fn(async()=>{throw Error('running');});
  const check=register({api,registerAction:vi.fn()},{selectors:{activeProfile:()=>({gameId,id:'a'})}},
    ()=>true,()=>root,(key:string)=>key,closed);
  await check();
  expect(closed).not.toHaveBeenCalled();
  await check(true);
  expect(closed).toHaveBeenCalledOnce();
  mods.wrapper={id:'ZanZarah-dgVoodoo2-2.87.6'};
  await check(true);
  expect(closed).toHaveBeenCalledOnce();
  expect(api.showDialog).not.toHaveBeenCalled();
  expect(await readdir(sys)).toEqual([]);
});
it('disables the watermark once on generated defaults and preserves user edits',async()=>{
  const sys=await setup();
  const file=join(sys,'dgVoodoo.conf');
  const gameId='zanzarahthehiddenportal';
  const api={getState:()=>({persistent:{mods:{[gameId]:{wrapper:{id:'ZanZarah-dgVoodoo2-2.87.6'}}}}}),sendNotification:vi.fn()};
  const check=register({api,registerAction:vi.fn()},{selectors:{activeProfile:()=>({gameId,id:'a'})}},
    ()=>true,()=>root,(key:string)=>key,async()=>{});
  for(const name of ['DDraw.dll','D3DImm.dll'])await writeFile(join(sys,name),'dgVoodoo','utf16le');
  await check(true);
  const defaults=await readFile(file,'utf8');
  expect(defaults).toContain('[DirectX]\r\ndgVoodooWatermark = false\r\n');
  await writeFile(file,defaults.split('[DirectX]')[0]);
  await check(true);
  await check(true);
  expect(await readFile(file,'utf8')).toBe(defaults);
  const custom=defaults.replace('false','true');
  await writeFile(file,custom);
  await check(true);
  expect(await readFile(file,'utf8')).toBe(custom);
});
it('offers only bundled dgVoodoo2 without a deployed preset',async()=>{
  const sys=await setup();
  await writeFile(join(sys,'ReShade.ini'),'[GENERAL]');
  const result=await scan(sys);
  expect(result.missing.map((x:{name:string})=>x.name)).toEqual(['DDraw.dll','D3DImm.dll']);
  expect(Object.keys(result.config)).toEqual(['dgVoodoo.conf']);
  await writeFile(join(sys,'DDraw.dll'),'custom wrapper');
  expect((await scan(sys)).missing).toEqual([]);
  expect((await scan(sys)).config).toEqual({});
});
it('resolves known techniques, includes and x86 components without fetching unknown effects',async()=>{
  const sys=await setup();
  await writeFile(join(sys,'test.ini'),'Techniques=MXAO@qUINT_mxao.fx,Bloom@qUINT_bloom.fx,FXAA@FXAA.fx,X@custom.fx\n');
  const state=await scan(sys);
  expect(state.missing).toHaveLength(10);
  expect(state.manual).toEqual(['custom.fx']);
  expect(state.config['ReShade.ini']).toContain('DepthCopyBeforeClears=1');
  expect(state.config['ReShade.ini']).toContain('PresetPath=.\\test.ini');
  expect(state.config['dgVoodoo.conf']).toContain('forcemin24bit');
});
it('respects existing proxies, alternate folders and user settings',async()=>{
  const sys=await setup();
  const sub=join(sys,'reshade-shaders','Shaders','My effects');
  await mkdir(sub,{recursive:true});
  await writeFile(join(sys,'test.ini'),'Techniques=MXAO@qUINT_mxao.fx\n');
  await writeFile(join(sub,'quint_MXAO.fx'),'custom');
  await writeFile(join(sys,'ReShade.ini'),'[DEPTH]\nDepthCopyBeforeClears=1');
  await writeFile(join(sys,'dxgi.dll'),'another loader');
  await writeFile(join(sys,'DDraw.dll'),'other');
  const result=await scan(sys);
  expect(result.missing.map((x:{name:string})=>x.name)).toEqual(['qUINT_common.fxh']);
  expect(result.manual).toEqual(['DDraw.dll + D3DImm.dll','dxgi.dll']);
  expect(result.config['ReShade.ini']).toBeUndefined();
});
it('offers a localized action and leaves files untouched on cancellation and profile change',async()=>{
  const sys=await setup();
  await writeFile(join(sys,'test.ini'),'Techniques=Bloom@qUINT_bloom.fx\n');
  const profile={id:'a',gameId:'zanzarahthehiddenportal'};
  const api={getState:()=>({}),sendNotification:vi.fn(),showDialog:vi.fn(),showErrorNotification:vi.fn()};
  const ctx={api,registerAction:vi.fn()};
  const closed=vi.fn();
  const check=register(ctx,{selectors:{activeProfile:()=>profile}},()=>true,()=>root,(key:string)=>'ru '+key,closed);
  await check();
  const action=api.sendNotification.mock.calls[0][0].actions[0];
  api.showDialog.mockResolvedValueOnce({action:'ru Cancel'});
  await action.action();
  expect(api.showDialog.mock.calls[0][3][1].label).toBe('ru Set up dgVoodoo2');
  api.showDialog.mockImplementationOnce(()=>{profile.id='b';return {action:'ru Set up dgVoodoo2'};});
  await ctx.registerAction.mock.calls[0][5]();
  expect(api.showErrorNotification).toHaveBeenCalledOnce();
  expect(closed).not.toHaveBeenCalled();
  expect(await readdir(sys)).toEqual(['test.ini']);
});
