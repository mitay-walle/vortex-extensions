import { expect, it } from 'vitest';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';
import { mkdirSync, copyFileSync, readdirSync, readFileSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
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

it.skipIf(!process.env.ZAN_RELEASES||!process.env.ZAN_STEAM_ORIGINAL)('composes item and inline PNGs over Steam atlases, retaining markers and masks',()=>{
  const stage=mkdtempSync(join(tmpdir(),'zan-icons-'));
  const root=join(process.env.ZAN_STEAM_ORIGINAL!,'../..');
  const releases=process.env.ZAN_RELEASES!;
  const {packedSheet}=createRequire(import.meta.url)('./merge.js');
  const names=['ITM000','CLS000','CLS001','FSP000','INF000','LOG000'];
  const mods=['tools','red','blue'].map(installationPath=>({installationPath,type:'root'}));
  const tools=join(stage,'tools');
  const deployed=new Set<string>();
  const run=()=>compile(mods,stage,root,deployed,String,'atlas');
  try {
    mkdirSync(join(tools,'Data'),{recursive:true});
    for(const n of ['01','04']){
      const f='Data/_fb0x'+n+'.fbs';
      copyFileSync(join(root,f),join(tools,f));
    }
    const zip=readdirSync(releases).filter(f=>/^ZanZarah-Modding-Tools-.*zip$/.test(f)).sort((a,b)=>a.localeCompare(b,'en',{numeric:true})).at(-1)!;
    execFileSync('tar',['-xf',join(releases,zip),'-C',tools,'System/ZanScripts/ZanMerge.cjs']);
    const file='icons/p.png';
    const item={db:4,uid:'23173793',file};
    function stageIcons(modId:string,icons:object[],png?:string){
      const dir=join(stage,modId,'Configs/ZanMerge'), art=join(dir,'Portraits',modId);
      mkdirSync(join(art,'icons'),{recursive:true});
      if(png)writeFileSync(join(art,file),Buffer.from(png,'base64'));
      writeFileSync(join(dir,modId+'.json'),JSON.stringify({version:1,modId,icons}));
    }
    const frames=(frame:number)=>names.map(sheet=>({sheet,frame,file}));
    stageIcons('red',[item,...frames(0).slice(1)],'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGP4z8DQAAAEgQGALFXOsAAAAABJRU5ErkJggg==');
    stageIcons('blue',frames(1),'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGNgYPj/HwADAgH/5ncLrgAAAABJRU5ErkJggg==');
    const rel=(name:string)=>'Resources/Bitmaps/'+name+'.BMP';
    for(const name of names)for(const suffix of ['T','M'])deployed.add(join(rel(name+suffix)).toLowerCase());
    const files=run();
    expect(Object.keys(files)).toHaveLength(11);
    for(const name of names){
      let end=0;
      for(const suffix of name==='ITM000'?['T']:['T','M']){
        const key=rel(name+suffix), base=packedSheet(root,key), got=files[key];
        const w=base.readInt32LE(18),h=base.readInt32LE(22),b=base.readUInt16LE(28)/8;
        const start=base.readUInt32LE(10),stride=(b*w+3)&~3;
        const top=start+(h-1)*stride;
        if(suffix==='T')while(end<w&&!base.readUIntLE(top+3*end++,3)){}
        const second=end;
        if(suffix==='T')while(end<w&&!base.readUIntLE(top+3*end++,3)){}
        if(suffix==='T'){
          expect(got[start+2]).toBeGreaterThan(0);
          expect(got[start+second*b]).toBe(255);
        }else expect(got[start]).toBe(128);
        for(let y=0;y<h-1;y++)got.copy(base,start+y*stride,start+y*stride,start+y*stride+end*b);
        expect(got.equals(base),key).toBe(true);
      }
    }
    // A replacement may add items beyond the 84 retail frames.
    const texture=rel('ITM000T');
    mkdirSync(join(tools,'Resources/Bitmaps'),{recursive:true});
    stageIcons('blue',[{sheet:'ITM000',frame:94,file}]);
    expect(()=>run()).toThrow(/Use UID/);
    const start=files[texture].readUInt32LE(10);
    if(process.env.ZAN_ITEM_OVERRIDE){
      const originalSheet=join(root,texture);
      copyFileSync(originalSheet,join(tools,texture));
      const original=readFileSync(originalSheet),merged=run()[texture];
      expect(merged.length).toBe(original.length);
      const size=merged.readInt32LE(22)-1;
      expect(merged.readInt32LE(18)).toBe(95*size);
      for(let i=0;i<size;i++){
        const left=start+i*((95*size*3+3)&~3);
        expect(merged.subarray(left+3*size,left+282*size).equals(original.subarray(left+3*size,left+282*size))).toBe(true);
        expect(merged[left+282*size]).toBe(255);
      }
    }
    stageIcons('blue',[frames(0)[0]]);
    expect(run()[texture][start]).toBe(255);
    stageIcons('blue',[item,frames(0)[0]]);
    expect(()=>run()).toThrow(/duplicate frame/);
    stageIcons('blue',[{...item,uid:'FFFFFFFF'}]);
    expect(()=>run()).toThrow(/Unknown item/);
  } finally {rmSync(stage,{recursive:true,force:true});}
},30000);

it('routes full Studio packages without trusting stale field claims',()=>{
  const temp=mkdtempSync(join(tmpdir(),'zan-full-'));
  try {
    const { packageClaims }=createRequire(import.meta.url)('./merge.js');
    const folder='Configs/ZanMerge/';
    mkdirSync(join(temp,folder),{recursive:true});
    const copy=(source:string)=>({type:'copy',source,destination:source});
    const files=['one','two'].map((modId,i)=>{
      const file=folder+modId+'.json';
      writeFileSync(join(temp,file),JSON.stringify({version:1,modId,database:{lang:'en',changes:[
        {db:3,uid:'82C63C12',key:i?'priceB':'priceA',expected:7,value:8}
      ]}}));
      return copy(file);
    });
    const asset=copy('Resources/Bitmaps/WIZ000T.BMP');
    const input={instructions:[...files,asset,copy(folder+'Fields/stale.claim')]};
    const output=packageClaims(input,temp,String);
    expect(output.instructions.slice(0,3)).toEqual([...files,asset]);
    expect(output.instructions.slice(3).map((s:any)=>s.destination)).toEqual(['A','B'].map(k=>folder+'Fields/3-82C63C12-price'+k+'.claim'));
    writeFileSync(join(temp,files[0].source),'{}');
    expect(packageClaims(input,temp,String).instructions[0].type).toBe('error');
  } finally { rmSync(temp,{recursive:true,force:true}); }
});
