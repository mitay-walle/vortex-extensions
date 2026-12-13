import { describe, expect, it, vi } from 'vitest';
import { tmpdir } from 'node:os';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { runInThisContext } from 'node:vm';

// Exercise the exact packaged entrypoint with Vortex's extension host stubbed.
// QueryArgs is the first discovery path in the current Vortex renderer.
function host(root: string) {
  const dist = join(import.meta.dirname,'../dist');
  const native = createRequire(join(dist,'index.js'));
  const profile={gameId:'xcom',modState:{one:{enabled:true}}};
  const state={persistent:{mods:{xcom:{one:{installationPath:'one'}}}}};
  const api = {getState:()=>state,onAsync:vi.fn()};
  const vortex = {selectors:{activeProfile:()=>profile,installPathForGame:()=>join(root,"stage"),discoveryByGame:()=>({path:root})},util:{},fs:{ensureDirWritableAsync:vi.fn()}};
  function load(name:string):any {
    if(name==='./save-game-manager') return {registerSaveGamePage:vi.fn()};
    if(name==='vortex-api') return vortex;
    if(!['./index','./gdl'].includes(name)) return native(name);
    const mod={exports:{}};
    const contents=readFileSync(join(dist,name+'.js'),'utf8');
    runInThisContext('(function(module,require){\n'+contents+'\n})')(mod,load);
    return mod.exports;
  }
  const ctx={api,registerTest:vi.fn(),registerGame:vi.fn(),registerInstaller:vi.fn(),registerMerge:vi.fn(),registerAction:vi.fn(),once:(fn:Function)=>fn()};
  expect(load('./index').default(ctx)).toBe(true);
  return {profile,game:ctx.registerGame.mock.calls[0][0], installer:ctx.registerInstaller.mock.calls[0],ctx};
}
describe('packaged Vortex extension',()=>{
  it.each([['steam','200510'],['gog','1558688142'],['manual','']])('supports %s parent directory',async(store,id)=>{
    const dir=join(import.meta.dirname,'fake-root',store);
    const {game,ctx}=host(dir);
    if(id) expect(game.queryArgs[store]).toEqual([{id}]);
    expect(game.requiredFiles).toEqual(['Binaries/Win32/XComGame.exe']);
    expect(game.executable()).toBe('Binaries/Win32/XComGame.exe');
    expect(game.supportedTools[0].requiredFiles).toEqual(['XEW/Binaries/Win32/XComEW.exe']);
    expect(game.queryModPath(dir)).toBe(dir);
    expect(ctx.registerMerge.mock.calls[0][2]).toBe('');
    expect(ctx.api.onAsync.mock.calls.map(args=>args[0])).toEqual(['did-deploy','did-purge']);
  });
  it('passes FOMOD and unrelated games through and routes the base game', async()=>{
    const {installer:[,,test,install]}=host(import.meta.dirname);
    expect((await test(['fomod/ModuleConfig.xml'],'xcom')).supported).toBe(false);
    expect((await test(['DefaultGame.ini'],'xcom2')).supported).toBe(false);
    expect((await test(['DefaultGame.ini'],'xcom')).supported).toBe(true);
    expect((await install(['DefaultGame.ini'],import.meta.dirname,'xcom',null,null,true)).instructions[0].destination)
      .toBe('XComGame/Config/DefaultGame.ini');
  });
});
it.each(['XEW','Vortex XCOM/Patches/EW'])('checks enabled %s mods across DLC and profile changes',async target=>{
  const dir=mkdtempSync(join(tmpdir(),'xcom-dlc-'));
  try {
    const {ctx,profile}=host(dir);
    const calls=ctx.registerTest.mock.calls;
    expect(calls.map(c=>c[1])).toContain('mod-activated');
    const check=calls.find(c=>c[1]==='profile-did-change')![2];
    mkdirSync(join(dir,'stage/one/Vortex XCOM/Patches/EU'),{recursive:true});
    expect(await check()).toBeUndefined();
    mkdirSync(join(dir,'stage/one',target),{recursive:true});
    expect((await check()).description.long).toContain('one');
    profile.modState.one.enabled=false;
    expect(await check()).toBeUndefined();
    profile.modState.one.enabled=true;
    profile.gameId='xcom2';
    expect(await check()).toBeUndefined();
    profile.gameId='xcom';
    mkdirSync(join(dir,'XEW/Binaries/Win32'),{recursive:true});
    writeFileSync(join(dir,'XEW/Binaries/Win32/XComEW.exe'),'overlay');
    expect((await check()).severity).toBe('warning');
    mkdirSync(join(dir,'XEW/XComGame/CookedPCConsole'),{recursive:true});
    writeFileSync(join(dir,'XEW/XComGame/CookedPCConsole/XComGame.upk'),'package');
    expect(await check()).toBeUndefined();
  } finally { rmSync(dir,{recursive:true,force:true}); }
});
it('backs up numbered save slots separately from profile data',async()=>{
  const {adapter}=createRequire(import.meta.url)('../dist/save-game-config.js');
  const dir=mkdtempSync(join(tmpdir(),'xcom-save-'));
  try {
    const accounts=await adapter.listManagedAccounts(dir,dir);
    const live=accounts[1].path;
    mkdirSync(live,{recursive:true});
    writeFileSync(join(live,'save1'),'campaign');
    writeFileSync(join(live,'profile.bin'),'settings');
    const saves=await adapter.listSaves(live);
    expect(saves.map((s:any)=>s.name)).toEqual(['save1']);
    const backup=adapter.getProfileSavePath(dir,'test');
    mkdirSync(backup,{recursive:true});
    await adapter.copyUniqueSaves(saves,backup);
    expect(readFileSync(join(backup,'save1'),'utf8')).toBe('campaign');
    expect(readFileSync(join(live,'save1'),'utf8')).toBe('campaign');
  } finally { rmSync(dir,{recursive:true,force:true}); }
});
