import { describe, expect, it } from 'vitest';
import { installXcom, plan } from './hooks';
import { parse, addLines, merger, apply } from './patches.js';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';

const ew = { ew:true, choose:async (_:string, a:string[])=>a[0], select:async (_:string,a:string[])=>a };
const last = {...ew,choose:async (_:string,a:string[])=>a.at(-1)!};
async function routes(files:string[], options:any=ew) {
  return (await plan(files,'__preview__',options)).instructions.filter(x=>x.type==='copy').map(x=>x.destination);
}
const data='XEW/XComGame/', cooked=data+'CookedPCConsole/';
describe('Nexus archive paths',()=>{
  it.each([
    ['DefaultNameList.ini',data+'Config/DefaultNameList.ini'],
    ['Config/DefaultModShivSlot.ini',data+'Config/DefaultModShivSlot.ini'],
    ['XComStrategyGame.int',data+'Localization/INT/XComStrategyGame.int'],
    ['XEW/XComUIShell.int',data+'Localization/INT/XComUIShell.int'],
    ['DLC_PackIn/DLC_PackIn.int','XComGame/DLC/PCConsole/DLC_PackIn/Config/DLC_PackIn.int'],
    ['FixedEUMaps/URB_Museum.upk',cooked+'URB_Museum.upk'],
    ['RocketRaccoon/ROCKET/RocketVP_Bank0_SF.upk',cooked+'RocketRaccoon/ROCKET/RocketVP_Bank0_SF.upk'],
    ['MiniModsCollection.u',cooked+'Mutators/MiniModsCollection.u'],
    ['XComSaveHelper.u',cooked+'Mutators/XComSaveHelper.u'],
    ['XComGame/CookedPCConsole/Mutators/GenderManager.u',cooked+'Mutators/GenderManager.u'],
    ['Localization/DEU/SquadronUnleashed.deu',data+'Localization/DEU/SquadronUnleashed.deu'],
    ['1080_TP_DropshipLaunch.bik',data+'Movies/1080_TP_DropshipLaunch.bik'],
    ['UI Mod Manager 1.5/engine/config/basegame.ini','XEW/engine/config/basegame.ini'],
    ['Long War EW 1.0 for PC-88-1-0.exe','Vortex XCOM/Installers/Long War EW 1.0 for PC-88-1-0.exe'],
    ['LW Rebalance v3.00.00 - Escalation Setup.exe','Vortex XCOM/Installers/LW Rebalance v3.00.00 - Escalation Setup.exe'],
    ['XCEWVersionManager_v1-2.exe','Vortex XCOM/Tools/XCEWVersionManager_v1-2.exe/XCEWVersionManager_v1-2.exe'],
    ['EW_Perk_Overhaul.txt','Vortex XCOM/Patches/EW/EW_Perk_Overhaul.txt.xcompatch'],
    ['ReShade.ini','XEW/Binaries/Win32/ReShade.ini'],
    ['save1.sav','Vortex XCOM/Saves/save1.sav'],
    ['Camo.tpf','Vortex XCOM/TexMod/Camo.tpf'],
  ])('%s',async (file,target)=>expect(await routes([file])).toEqual([target]));
  it('505 EU',async()=>expect(await routes(['DefaultNameList.ini'],{ew:false})).toEqual(['XComGame/Config/DefaultNameList.ini']));
  it('preserves both game trees',async()=>{
    const paths=['XComGame/Config/DefaultGame.ini','XEW/XComGame/Config/DefaultGame.ini'];
    expect(await routes(paths)).toEqual(paths);
    await expect(routes(paths,{ew:false})).rejects.toThrow('Enemy Within');
  });
  it('686 preserves LWR map folder',async()=>{
    const a=['LWRExtended/XComLWRMapPacks.ini','LWRExtended/Whiteout_office_park.upk'];
    expect(await routes(a)).toEqual(a.map(s=>cooked+'LWRMapPacks/'+s));
  });
  it('735 separate UI variants',async()=>{
    const a=['LW 1.0 version/Config/DefaultModsProfile.ini','EW version/Config/DefaultModsProfile.ini',
      'UI Mod Manager 1.4 (for EW)/Install_files/Config/DefaultModsProfile.ini','UI Mod Manager 1.5/engine/config/basegame.ini'];
    expect(await routes(a)).toEqual([data+'Config/DefaultModsProfile.ini']);
    expect(await routes(a,last)).toEqual([data+'Config/DefaultModsProfile.ini','XEW/engine/config/basegame.ini']);
  });
  it('820 emits loader changes as merge inputs',async()=>{
    const a=await plan(['CookedPCConsole/Mutators/ShivSlot.u'],'',ew);
    expect(a.instructions.filter(i=>i.type==='generatefile')).toHaveLength(2);
  });
  it('891 alternate config independent of ordering',async()=>{
    const a=['defaultgamecore - no class changes.ini',data+'Config/defaultgamecore.ini'];
    for(const order of [a,[...a].reverse()])expect((await plan(order,'',last)).instructions[0]).toMatchObject({source:a[0],destination:a[1]});
  });
  it('902 paired script and single variant',async()=>{
    const a=['INI for Perk Overhaul/XComGame/Config/DefaultGameCore.ini','INI standalone/XComGame/Config/DefaultGameCore.ini','README.txt','Requiem_difficulty_for_EW.txt'];
    expect((await plan(a,'',last)).instructions).toHaveLength(2);
    await expect(plan(a,'',{ew:true})).rejects.toThrow('variant');
  });
  it('blocks collisions instead of overwriting',async()=>await expect(routes(['a/Test.upk','b/test.upk'])).rejects.toThrow('Conflicting'));
  it.each(['../x.ini','foo\\..\\x.ini','/x.ini','CON.ini','foo:bar.ini','a/../x','XComGame.exe','Source files/src/ShivSlot/Classes/ShivSlotMutator.uc'])('refuses %s',async file=>{
    expect((await installXcom([file],'','xcom',ew)).instructions[0]).toMatchObject({type:'error',value:'fatal'});
  });
});
const block='/*<CONFIG>\nFILENAME=XComGame\\Config\\DefaultGame.ini\nSECTION=Example\nADDLINE=Foo=R\\e9publique\n</CONFIG>*/';
it('620 respects section and encoding, no duplicates',()=>{
  const changes=parse(block,'EW').edits.get(data+'Config/DefaultGame.ini');
  const buf=Buffer.from('\uFEFF[Example]\r\n[Other]\r\n','utf16le');
  const next=addLines(buf,changes);
  expect(next.toString('utf16le')).toBe('\uFEFF[Example]\r\nFoo=République\r\n[Other]\r\n');
  expect(addLines(next,changes)).toEqual(next);
});
it.each(['UPK_FILE=../x.upk','UPK_FILE=C:\\a.upk','UPK_FILE=a.upk\nBULK_FILE=foo','UPK_FILE=NUL.upk',block.replace('Config','..')])('blocks unsafe script %s',s=>expect(()=>parse(s,'EU')).toThrow());
it('uses same-mod base even when a patch is visited first, then rebuilds cleanly',async()=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'xcom-merge-'));
  try {
    const patch=path.join(dir,'mod/Vortex XCOM/Patches/EU/a.xcompatch');
    const base=path.join(dir,'mod/XComGame/Config/DefaultGame.ini');
    fs.mkdirSync(path.dirname(patch),{recursive:true});
    fs.mkdirSync(path.dirname(base),{recursive:true});
    fs.writeFileSync(base,'[Example]\n');
    fs.writeFileSync(patch,block);
    const m=merger(()=>dir,()=>undefined);
    expect(m.test({id:'other'},{})).toBeUndefined();
    const filter=m.test({id:'xcom'},{path:dir});
    expect(filter.filter(patch)).toBe(true);
    expect(filter.baseFiles()[0].out).toBe(path.normalize('XComGame/Config/DefaultGame.ini'));
    await m.merge(patch,path.join(dir,'out'));
    expect(filter.filter(base)).toBe(false);
    expect(fs.readFileSync(path.join(dir,'out/XComGame/Config/DefaultGame.ini'),'latin1')).toContain('République');
    expect(fs.readFileSync(base,'latin1')).toBe('[Example]\n');
    const second=patch.replace(path.sep+'mod'+path.sep,path.sep+'second'+path.sep);
    fs.cpSync(path.join(dir,'mod'),path.join(dir,'second'),{recursive:true});
    expect(filter.filter(second)).toBe(true);
    await expect(m.merge(second,path.join(dir,'out'))).rejects.toThrow('before the patch');
    expect(m.test({id:'xcom'},{path:dir}).filter(base)).toBe(false);
    await expect(apply(parse('UPK_FILE=Test.upk','EU'),dir,dir)).rejects.toThrow();
  } finally { fs.rmSync(dir,{recursive:true,force:true}); }
});
it('restores compression metadata on disable and purge without overwriting user updates',async()=>{
  const {syncSizes}=await import('./patches.js');
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'xcom-size-'));
  try {
    const file=path.join(root,cooked,'XComGame.upk.uncompressed_size');
    fs.mkdirSync(path.dirname(file),{recursive:true});
    fs.writeFileSync(file,'123');
    const deployment=[{source:'__merged',relPath:cooked+'XComGame.upk'}];
    syncSizes(root,deployment);
    syncSizes(root,deployment);
    expect(fs.existsSync(file)).toBe(false);
    syncSizes(root,[]);
    expect(fs.readFileSync(file,'utf8')).toBe('123');
    syncSizes(root,deployment);
    fs.writeFileSync(file,'new');
    expect(()=>syncSizes(root,[])).toThrow('Compare both');
    expect(fs.readFileSync(file,'utf8')).toBe('new');
  } finally { fs.rmSync(root,{recursive:true,force:true}); }
});
it('799 extensionless save excludes the user profile',async()=>{
  expect(await routes(['profile.bin','save371'])).toEqual(['Vortex XCOM/Saves/save371']);
});
it('448 prefers the GUI and preserves its private binaries',async()=>{
  expect(await routes(['PatcherGUI/Binaries/PatchUPK.exe','PatcherGUI/PatcherGUI.exe'])).toEqual([
    'Vortex XCOM/Tools/PatcherGUI/Binaries/PatchUPK.exe','Vortex XCOM/Tools/PatcherGUI/PatcherGUI.exe']);
});
it('445 can install the base portion without DLC',async()=>{
  expect(await routes(['Binaries/Win32/SweetFX/a.fx','xew/binaries/win32/d3d9.fx'],{ew:false})).toEqual(['Binaries/Win32/SweetFX/a.fx']);
});
it('882 creates one voice registration, independent of bank count',async()=>{
  const result=await plan(['RocketRaccoon/ROCKET/RocketVP_Bank0_SF.upk','RocketRaccoon/ROCKET/RocketVP_SF.upk'],'',ew);
  const changes=result.instructions.filter(i=>i.type==='generatefile');
  expect(changes).toHaveLength(1);
  expect(changes[0]).toMatchObject({data:expect.stringContaining('RocketVP.Voice_RocketVP')});
});
it('870 identifies presets by content and 79 separates ToolBoks INI scripts',async()=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'xcom-preset-'));
  try {
    fs.writeFileSync(path.join(dir,'enemy.ini'),'Techniques=ContrastAdaptiveSharpen@CAS.fx');
    fs.writeFileSync(path.join(dir,'custom.txt'),'MOD_NAME=sample\nUPK_FILE=XComGame.upk\n[INI]\nNUM_STARTING_SCIENTISTS=7');
    const result=await plan(['enemy.ini','custom.txt'],dir,ew);
    expect(result.instructions.map(i=>i.destination)).toEqual(['XEW/Binaries/Win32/enemy.ini','Vortex XCOM/Tools/ToolBoks/Custom Mods/custom.txt']);
  } finally { fs.rmSync(dir,{recursive:true,force:true}); }
});
it('54 offers a single preset and retains external helper',async()=>{
  const files=['XcomUberMod/UberMod/EnemyUnknown-Files/2-Only_BetterHP/DefaultGameCore.ini',
    'XcomUberMod/UberMod/EnemyWithin-files/3-Only_Money-n-Meld/DefaultGameCore.ini','XcomUberMod/XCOMModHelper/XCOMModHelper.exe'];
  expect(await routes(files)).toEqual([data+'Config/DefaultGameCore.ini','Vortex XCOM/Tools/XCOMModHelper/XCOMModHelper.exe']);
  expect((await routes(files,{ew:false}))[0]).toEqual('XComGame/Config/DefaultGameCore.ini');
});
it('88 rejects wrong baselines and leaves the original intact',async()=>{
  const {patchExecutable}=await import('./longwar.js');
  const xml=[1,2,3].map(x=>'<FindValue>0'+x+'</FindValue><ReplaceValue>1'+x+'</ReplaceValue>').join('');
  const baseline=Buffer.from([1,2,3]);
  expect(patchExecutable(baseline,xml)).toEqual(Buffer.from([17,18,19]));
  expect([...baseline]).toEqual([1,2,3]);
  expect(()=>patchExecutable(Buffer.from([1,1,2,3]),xml)).toThrow('compatible');
  expect(()=>patchExecutable(Buffer.from([1,2]),xml)).toThrow('compatible');
});
