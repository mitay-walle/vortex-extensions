import { expect, it } from 'vitest';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { readFileSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
const { install, register, compile, describe: outputsFor } = createRequire(import.meta.url)('./merge.js');

it('routes source archives and exposes shared fields to native rules without claiming Tools samples',()=>{
  const temp=mkdtempSync(join(tmpdir(),'zan-source-'));
  try {
    expect(install(['System/ZanScripts/Healing.zan.json'],temp,String)).toBeUndefined();
    const plan=(id:string,key:string)=>{
      const file=id+'.zan.json';
      const mod={version:1,modId:id,release:'1.2.0',requires:{library:'1.1.0'},
        database:{lang:'en',changes:[{db:3,uid:'82C63C12',key,expected:7,value:9}]}};
      writeFileSync(join(temp,file),JSON.stringify(mod));
      return install([file],temp,String).instructions;
    };
    const a=plan('prices','priceA'),b=plan('balance','priceA'),c=plan('extra','priceB');
    expect(a[0].destination).toBe('Configs/ZanMerge/prices.json');
    expect(a.at(-1).destination).toBe(b.at(-1).destination);
    expect(a.at(-1).destination).not.toBe(c.at(-1).destination);
    expect(a).toContainEqual({type:'rule',rule:{type:'requires',reference:{logicalFileName:'zanmerge.library',versionMatch:'>=1.1.0'}}});
    for(const file of ['../prices.zan.json','nested/../prices.zan.json']){
      expect(install([file],temp,String).instructions[0].type).toBe('error');
    }
    expect(install(['prices.zan.json','balance.zan.json'],temp,String).instructions[0].type).toBe('error');
    expect(()=>compile([],temp,temp,new Set(),String)).toThrow(/Modding Tools/);
  } finally { rmSync(temp,{recursive:true,force:true}); }
});

it('limits native merging to ZanZarah root sources',()=>{
  const id='zanzarahthehiddenportal';
  let match:Function=()=>{};
  register({api:{getState:()=>({persistent:{profiles:{},mods:{}}})},once:()=>{},
    registerMerge:(test:Function,_merge:Function,type:string)=>{expect(type).toBe('root');match=test;}},
    {activeProfile:()=>({}),installPathForGame:()=>tmpdir()},{},String);
  expect(match({id:'other'})).toBeUndefined();
  const merger=match({id},{path:tmpdir()});
  expect(merger.filter(join(tmpdir(),'SomeMod','Data','_fb0x04.fbs'))).toBe(false);
  expect(merger.filter(join(tmpdir(),'SomeMod','Configs','ZanMerge','Fields','3-82C63C12-priceA.claim'))).toBe(true);
  expect(merger.baseFiles([])).toEqual([]);
});
it('claims one Vortex conflict per new record and rejects damaged UTF-8',()=>{
  const temp=mkdtempSync(join(tmpdir(),'zan-record-'));
  try{
    const file='test.zan.json';
    const plan=(id:string,uid:string)=>{
      writeFileSync(join(temp,file),JSON.stringify({modId:id,version:1,database:{lang:'ru',add:[{db:2,uid,template:'80808081',values:{text:'sample'}}]}}));
      return install([file],temp,String).instructions.at(-1).destination;
    };
    expect(plan('a','ABCDEF01')).toBe('Configs/ZanMerge/Fields/2-ABCDEF01-record.claim');
    expect(plan('a','ABCDEF01')).toBe(plan('b','ABCDEF01'));
    expect(plan('a','ABCDEF01')).not.toBe(plan('b','ABCDEF11'));
    const bytes=readFileSync(join(temp,file));
    bytes[bytes.indexOf('sample')]=0xff;
    writeFileSync(join(temp,file),bytes);
    expect(install([file],temp,String).instructions[0].type).toBe('error');
  }finally{rmSync(temp,{recursive:true,force:true});}
});

it('claims quest ownership independently from greetings and merges state rules',()=>{
  const uid='8B410394';
  const base={event:'NpcInteraction',uid};
  const description=outputsFor({version:1,state:[{event:'Saving',key:'visits',add:1}],handlers:[{...base,quest:{from:0,to:1}}]});
  expect(description.outputs).toEqual(['Configs/ZanState.rules','Data/_fb0x05.fbs']);
  expect([...description.markers]).toEqual(['5-8B410394-quest']);
  expect(outputsFor({version:1,handlers:[base]}).markers.size).toBe(0);
  expect(()=>outputsFor({version:1,handlers:[{...base,uid:'../',quest:{}}]})).toThrow();
});

it('claims both linked NPCs and emits save rules for the quest stage',()=>{
  const mod={version:1,handlers:[{event:'NpcInteraction',uid:'B517A5B4',quest:{defeat:{uid:'7982B534'}}}]};
  const description=outputsFor(mod);
  expect([...description.markers]).toEqual(['5-B517A5B4-quest','5-7982B534-quest']);
  expect(description.outputs).toContain('Configs/ZanState.rules');
  mod.handlers[0].quest.defeat.uid='../';
  expect(()=>outputsFor(mod)).toThrow();
});

it('isolates portrait sources and exposes shared UID claims',()=>{
  const temp=mkdtempSync(join(tmpdir(),'zan-icon-'));
  try{
    const file='a.zan.json',icon='icons/A.png';
    const mod={modId:'a',version:1,icons:[{uid:'ABCDEF00',db:1,file:icon}]};
    writeFileSync(join(temp,file),JSON.stringify(mod));
    const plan=install([file,icon],temp,String).instructions;
    expect(plan).toContainEqual({type:'copy',source:icon,destination:'Configs/ZanMerge/Portraits/a/'+icon});
    expect(plan.at(-1).destination).toBe('Configs/ZanMerge/Fields/portrait-ABCDEF00.claim');
    expect(install([file],temp,String).instructions[0].type).toBe('error');
    expect(install([file,icon,'extra.png'],temp,String).instructions[0].type).toBe('error');
    expect(()=>outputsFor({...mod,icons:[...mod.icons,...mod.icons]})).toThrow();
    expect(()=>outputsFor({...mod,icons:[{...mod.icons[0],file:'icons/../x.png'}]})).toThrow();
  }finally{rmSync(temp,{recursive:true,force:true});}
});

it('identifies only the matching fairy reservation in a blocked slot',()=>{
  const {blockedMessage}=createRequire(import.meta.url)('./merge.js');
  const {mkdirSync}=createRequire(import.meta.url)('node:fs');
  const temp=mkdtempSync(join(tmpdir(),'zan-guard-'));
  try{
    const path=join(temp,'ZanFairyIds','zanzarahthehiddenportal');
    mkdirSync(path,{recursive:true});
    writeFileSync(join(path,'test.json'),JSON.stringify({records:[{uid:'ABCDEF00',number:189,modId:'fairy-b'}]}));
    const notify=(saved:string)=>blockedMessage(join(temp,'mods'),'test',{uid:'ABCDEF00',slot:1,saved},(_:string,v:any)=>v.mod);
    expect(notify('189')).toBe('fairy-b');
    expect(notify('188')).toBeUndefined();
  }finally{rmSync(temp,{recursive:true,force:true});}
});

it('claims only matching section, model occurrence and field',()=>{
  const keys=(field:string,key='7:0',section='Models_v3')=>[...outputsFor({version:1,scenes:[{
    name:'sc_0203',sha256:'a'.repeat(64),models:[{section,key,values:{[field]:1}}]
  }]}).markers];
  expect(keys('color')).toHaveLength(1);
  expect(keys('color')).not.toEqual(keys('position'));
  expect(keys('color')).not.toEqual(keys('color','7:1'));
  expect(keys('color')).not.toEqual(keys('color','7:0','FOModels_v4'));
  expect(()=>keys('../')).toThrow();
});
