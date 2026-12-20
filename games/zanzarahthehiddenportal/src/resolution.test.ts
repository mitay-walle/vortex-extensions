import { expect, it, vi } from 'vitest';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';
import { runInThisContext } from 'node:vm';
import { cpSync, readdirSync, mkdtempSync, mkdirSync, readFileSync, writeFileSync, existsSync, rmSync } from 'node:fs';

const dist = join(import.meta.dirname, '../dist');
const native = createRequire(join(dist, 'index.js'));
const runtime = join(import.meta.dirname,'../../../../ZanZarah/ModdingTools/Deployment');
const { patch, stock, inspect, parse, manualFov, hash } = native('./resolution');
const wide = ['1280x720','1920x1080','2560x1440'];
const id = 'zanzarahthehiddenportal';

it('selects one Steam Fixer language without replacing the runtime or HD movies',async()=>{
  const {select}=native('./fixer');
  const files=['install_zms.ps1','zanthp_language.exe','localization/ru/_fb0x02.fbs',
    'localization/ru/_fb0x06.fbs','localization/ru/System/binkw32.dll','localization/en/_fb0x02.fbs',
    'localization/overlay_ru/RESOURCES/BITMAPS/FNT000M.BMP','localization/ru/video/_v000.bik',
    'localization/ru/audio/SFX/VOICES/AMY/IDL000.WAV','localization/ru/video/../hack.bik',
    'localization/ru/video copy/_v000.bik'].map(f=>'repo\\'+f.replaceAll('/','\\'));
  const api={showDialog:vi.fn(async()=>({action:'Russian',input:{voices:true,videos:false}}))};
  const t=(key:string)=>key;
  expect(await select(['Data/_fb0x02.fbs'],api,t)).toBeUndefined();
  expect(api.showDialog).not.toHaveBeenCalled();
  const plan=await select(files,api,t);
  expect(plan.instructions.map((i:any)=>i.destination||i.value)).toEqual([
    'Data/_fb0x02.fbs','Data/_fb0x06.fbs','Resources/bitmaps/fnt000m.bmp',
    'Resources/Audio/SFX/VOICES/AMY/idl000.wav','root']);
  api.showDialog.mockResolvedValue({action:'Russian',input:{voices:false,videos:true}});
  const media=await select(files,api,t);
  expect(media.instructions.filter((i:any)=>i.destination?.endsWith('.bik'))).toHaveLength(1);
  expect((await select([...files,files[2]],api,t)).instructions[0].type).toBe('error');
});

function fixture() {
  const b = Buffer.alloc(4096);
  b.write('MZ');
  b.writeUInt32LE(128,60);
  b.write('PE',128);
  b.writeUInt16LE(0x14c,132);
  b.writeUInt16LE(1,134);
  b.writeUInt16LE(224,148);
  b.writeUInt16LE(0x10b,152);
  for (const pos of [700,751,810,891,1056,1121]) {
    [640,800,1024].forEach((w,i) => {
      b.writeUInt32LE(w,pos+i*12);
      b.writeUInt16LE(w*3/4,pos+i*12+4);
    });
  }
  b.writeUInt32LE(1024,1800);
  b.writeUInt16LE(768,1804);
  return b;
}

it('keeps stray literals, edits all six tables, and replaces the ZZRP trailer', () => {
  const input = fixture();
  const out = patch(input,wide,false);
  expect(out.subarray(1800,1806)).toEqual(input.subarray(1800,1806));
  expect(inspect(out).modes).toEqual(wide);
  expect(out.length).toBe(input.length+32);
  expect(patch(out,stock,false).subarray(0,input.length)).toEqual(input);
  expect(manualFov('1920x1080')).toBe('fov 1350,750');
  expect(manualFov('3440x1440')).toBe('fov 1800,750');
});

it('refuses partial tables, invalid metadata, duplicates and incompatible automatic FOV', () => {
  const broken = fixture();
  broken[700] = 0;
  expect(() => inspect(broken)).toThrow();
  expect(() => patch(fixture(),wide,true)).toThrow(/Steam/);
  const out = patch(fixture(),wide,false);
  out[out.length-8] = 2;
  expect(() => inspect(out)).toThrow(/metadata/);
  for (const mode of ['0x0','65536x1','1x-5','1920x1080','HD']) {
    expect(() => parse([mode,wide[1],wide[2]])).toThrow();
  }
});

// Run the packaged hooks with real files in a disposable game folder.
function host(root:string) {
  const watchWindow = vi.fn();
  let game = id;
  let running = false;
  const api = { getState:()=>({persistent:{profiles:{test:{gameId:id}}}}), sendNotification:vi.fn(), onAsync:vi.fn() };
  const ctx = { api, registerGame:vi.fn(), registerInstaller:vi.fn(), registerModType:vi.fn(),
    registerAction:vi.fn(), registerSettings:vi.fn(), registerStartHook:vi.fn(), once:vi.fn() };
  const load = (name:string):any => {
    if (name==='./window') return { watchWindow };
    if (name==='vortex-api') return { selectors:{activeGameId:()=>game,installPathForGame:()=>undefined,discoveryByGame:()=>({path:root})} };
    if (name==='child_process') return { execFile:(_exe:string,_a:any,_b:any,done:Function) =>
      done(null,{stdout:running ? '"zanthp.exe","123"' : ''}) };
    if (name==='./save-game-manager') return { registerSaveGamePage:vi.fn() };
    if (!['./index','./gdl-entry','./gdl'].includes(name)) return native(name);
    const mod={exports:{}};
    const contents=readFileSync(join(dist,name+'.js'),'utf8');
    runInThisContext('(function(module,require){\n'+contents+'\n})')(mod,load);
    return mod.exports;
  };
  expect(load('./index').default(ctx)).toBe(true);
  expect(ctx.registerGame.mock.calls[0][0].id).toBe(id);
  const studio=ctx.registerGame.mock.calls[0][0].supportedTools.find((tool:any)=>tool.id==='zanzarah-studio');
  expect(studio.executable()).toBe('System/Studio/Studio.exe');
  expect(studio.requiredFiles).toContain('System/Studio/Studio.cmd');
  expect(ctx.registerInstaller).toHaveBeenCalled();
  expect(ctx.registerAction.mock.calls.filter(args=>args[0]==='mod-icons').map(args=>args[4])).toEqual(['dgVoodoo2','ReShade']);
  expect(ctx.registerSettings).not.toHaveBeenCalled();
  const launch = ctx.registerStartHook.mock.calls[0][2];
  return { api, launch, watchWindow, activate:ctx.once.mock.calls.at(-1)![0], active:(v:boolean)=>game=v?id:'other',
    busy:(v:boolean)=>running=v };
}

const controls = native('./controls');
it.skipIf(!process.env.ZAN_RELEASES)('installs upscale only through Foundation and reverses it after removal',async()=>{
  const root=mkdtempSync(join(tmpdir(),'zan-packages-'));
  try {
    const unpack=(name:string)=>{
      const latest=readdirSync(process.env.ZAN_RELEASES!).filter(f=>f.startsWith('ZanZarah-'+name+'-')&&f.endsWith('.zip')).sort((a,b)=>a.localeCompare(b,'en',{numeric:true})).at(-1);
      expect(latest).toBeTruthy();
      execFileSync('tar',['-xf',join(process.env.ZAN_RELEASES!,latest!),'-C',root]);
      if(name==='UI-Upscale' && existsSync(join(root,'fomod','ModuleConfig.xml'))) {
        for(const part of ['Base','Original']) cpSync(join(root,part,'Resources'),join(root,'Resources'),{recursive:true});
      }
    };
    mkdirSync(join(root,'System'));
    const exe=join(root,'System','zanthp.exe');
    const original=readFileSync(process.env.ZAN_STEAM_ORIGINAL!);
    writeFileSync(exe,original);
    const {api,activate}=host(root);
    await activate();
    const plain=readFileSync(exe);
    const check=async(lang?:string,bridge=false,menu=false)=>{
      await api.onAsync.mock.calls.find(args=>args[0]==='did-deploy')![1]('test');
      expect(api.sendNotification).not.toHaveBeenCalled();
      const {flags,clean}=controls.split(readFileSync(exe),original);
      expect(clean.equals(lang ? patch(original,stock,true) : original)).toBe(true);
      expect(flags.fullUI).toBe(lang);
      const deployed=readFileSync(exe);
      if(lang) {
        expect(deployed.readInt32LE(0x1a3fb7)+0x5a3fbb).toBe(0x640125);
        expect(deployed.readUInt32LE(0x591f0)).toBe(454);
        const damaged=Buffer.from(deployed);
        damaged[0x21176c]^=1;
        expect(()=>controls.split(damaged,original)).toThrow();
      } else {
        expect(deployed.readUInt32LE(0x591f0)).toBe(470);
      }
      expect(!!flags.tools).toBe(bridge);
      expect(flags.menu).toBe(menu);
      expect(deployed.readUInt32LE(0x27a18)).toBe(menu ? 0x5a5da0 : 0x5a5e04);
      expect(deployed.subarray(0x1a5e00,0x1a5e08)).toEqual(original.subarray(0x1a5e00,0x1a5e08));
      if(menu){
        const previous=Buffer.from(deployed);
        expect(deployed.readFloatLE(0x1a5da0)).toBe(1);
        previous.writeUInt32LE(0x5a5e00,0x27a18);
        expect(controls.split(previous,original).clean.equals(clean)).toBe(true);
        original.copy(previous,0x27a16,0x27a16,0x27a1c);
        expect(controls.split(previous,original).clean.equals(clean)).toBe(true);
      }
    };
    unpack('UI-Upscale');
    await check();
    expect(readFileSync(exe).equals(plain)).toBe(true);
    unpack('Modding-Tools');
    const bitmap=join(root,'Resources','Bitmaps');
    if(existsSync(join(bitmap,'ZFonts.json'))){
      for(let i=0;i<5;i++)for(const side of ['T','M']){
        const rel='Resources/Bitmaps/FNT00'+i+side+'.BMP';
        writeFileSync(join(root,rel),native('./merge').packedSheet(join(process.env.ZAN_STEAM_ORIGINAL!,'../..'),rel));
      }
      const art=join(bitmap,'ZUI2.json');
      const index=readFileSync(art);
      // UI Upscale 2.16 also lists native font names in the artwork index.
      // Test independent font loading below with the entire artwork index removed.
      const nativeFonts=JSON.parse(index.toString()).filter((a:any)=>a.name.startsWith('FNT'));
      for(const entry of nativeFonts) expect(entry.name).toMatch(/^FNT00[0-4]$/);
      const button=join(bitmap,'ZBT000T.BMP'),buttonData=readFileSync(button);
      rmSync(button);
      rmSync(art);
      await check('z',true);
      expect(readFileSync(exe).toString('ascii',0x1c88d8,0x1c88de)).toBe('zfn000');
      expect(readFileSync(exe).toString('ascii',0x1c8b7c,0x1c8b82)).toBe('mno001');
      const mask=join(bitmap,'ZFN002M.BMP'),saved=readFileSync(mask);
      writeFileSync(mask,'bad mask');
      await check(undefined,true);
      writeFileSync(mask,saved);
      writeFileSync(button,buttonData);
      writeFileSync(art,index);
    }
    expect(await native('./state-hooks').available(root,'guard')).toBe(true);
    await check('z',true);
    if(existsSync(join(root,'Level','Resources'))) {
      cpSync(join(root,'Level','Resources'),join(root,'Resources'),{recursive:true});
      await check('z',true);
    }
    const bridgePath=join(root,'System','ZanBridge.dll');
    const bridgeBytes=readFileSync(bridgePath);
    writeFileSync(bridgePath,Buffer.concat([bridgeBytes,Buffer.from([0])]));
    await check('z',false);
    writeFileSync(bridgePath,bridgeBytes);
    unpack('Overhaul');
    await check('z',true,true);
    rmSync(join(root,'Configs','ZanZarah-Overhaul.json'));
    rmSync(join(root,'System','ZanScripts','ZanDeploy.cjs'));
    await check(undefined,true);
    unpack('Modding-Tools');
    await check('z',true);
    const custom=join(root,'Resources','Bitmaps','WIZ000T.BMP');
    writeFileSync(custom,'custom sheet');
    await check('z',true);
    expect(readFileSync(exe).toString('ascii',0x1c8908,0x1c890e)).toBe('wiz000');
    expect(readFileSync(custom,'utf8')).toBe('custom sheet');
    for(const name of ['ITM000','CLS000','CLS001','FSP000','INF000','LOG000']){
      for(const suffix of name==='ITM000'?['T']:['T','M']){
        const rel='Resources/Bitmaps/'+name+suffix+'.BMP';
        const bytes=native('./merge').packedSheet(join(process.env.ZAN_STEAM_ORIGINAL!,'../..'),rel);
        bytes[bytes.readUInt32LE(10)]^=1;
        writeFileSync(join(root,rel),bytes);
      }
    }
    await check('z',true);
    expect(readFileSync(exe).toString('ascii',0x1c8900,0x1c8906)).toBe('itm000');
    expect(readFileSync(exe).subarray(0x35cd1,0x35cdb)).toEqual(original.subarray(0x35cd1,0x35cdb));
  } finally { rmSync(root,{recursive:true,force:true}); }
},180000);
function strings(english:boolean) {
  return Buffer.concat([[0xc1173521,'Mouse Inversion'],[0x17732521,'Mouse Speed'],
    [0x18ed3121,'Mouse Smoothing'],[0x96021121,'Run forwards']].map(([uid,title])=>{
    const text=Buffer.from((english?title:'Andere')+'\0');
    const head=Buffer.alloc(20);
    head.writeUInt32LE(Number(uid));
    head.writeUInt32LE(3,4);
    head.writeUInt32LE(text.length,16);
    return Buffer.concat([head,text]);
  }));
}

it('recognizes the deployed menu strings and rejects partial or unrelated data',()=>{
  expect(controls.englishUI(strings(true))).toBe(true);
  expect(controls.englishUI(strings(false))).toBe(false);
  expect(controls.englishUI(strings(true).subarray(0,-1))).toBe(false);
  expect(controls.englishUI(Buffer.from('Mouse Inversion Mouse Speed Mouse Smoothing Run forwards'))).toBe(false);
});

it('does not patch unverified images or add a settings tab',async()=>{
  const root=mkdtempSync(join(tmpdir(),'zan-unsupported-'));
  try {
    mkdirSync(join(root,'System'));
    const file=join(root,'System','zanthp.exe');
    writeFileSync(file,fixture());
    await host(root).activate();
    expect(existsSync(file+'.vortex-resolution.bak')).toBe(false);
  } finally { rmSync(root,{recursive:true,force:true}); }
});

it.skipIf(!process.env.ZAN_STEAM_ORIGINAL)('matches Albeoris bdd5d1f9 Steam output byte for byte',()=>{
  const bytes=readFileSync(process.env.ZAN_STEAM_ORIGINAL!);
  expect(hash(patch(bytes,[stock[0],stock[1],wide[2]],true))).toBe('b75684fd95e62679bf2b3c7c93e5a78100f4ba39106d8dc6b9f100d68519e0eb');
  expect(hash(patch(bytes,wide,true))).toBe('8c9dbf6dbfb7c81494221303698a7fe605216ff3b6a5977a505730d60438996f');
});

function stockConfig() {
  const cfg=Buffer.alloc(508);
  cfg.writeUInt32LE(21,111);
  cfg.write('[ConfigInputBindings]',115);
  cfg.writeUInt32LE(29,136);
  cfg.writeUInt32LE(16,488);
  cfg.write('[ConfigInputEnd]',492);
  for(const [slot,key] of [[0,200],[1,208],[2,205],[3,203],[6,12],[7,14],[8,13],[18,209],[19,201]]) {
    cfg.writeUInt32LE(slot>=6 && slot<=8 ? 1 : 0,140+12*slot);
    cfg.writeUInt32LE(key,148+12*slot);
  }
  return cfg;
}
it('maps the stock layout and protects custom keys, conflicts and incomplete configs',()=>{
  const cfg=stockConfig();
  const next=controls.modernBindings(cfg);
  expect([0,1,2,3,6,7,8,18,19].map(i=>[next[140+i*12],next[148+i*12]])).toEqual([
    [0,17],[0,31],[0,32],[0,30],[1,12],[1,13],[0,57],[0,18],[0,16]]);
  expect(controls.modernBindings(next)).toBeUndefined();
  expect(controls.modernBindings(cfg.subarray(0,480))).toBeUndefined();
  cfg[148+12*10]=17;
  expect(controls.modernBindings(cfg)).toBeUndefined();
  cfg[148+12*10]=1;
  cfg[148]=24;
  expect(controls.modernBindings(cfg)).toBeUndefined();
});

it.skipIf(!process.env.ZAN_STEAM_ORIGINAL)('syncs labels at launch and deployment, preserving Amy Y and FOV',async()=>{
  const patchEngine = native(join(runtime,'controls.js'));
  function compose(base:Buffer,flags:any,modes?:string[]) {
    return controls.compose(base,{overhaul:controls.overhaul,...flags},modes,patchEngine);
  }
  const release = readFileSync(join(runtime,'../../Overhaul/ZanZarah-Overhaul.json'));
  const root=mkdtempSync(join(tmpdir(),'zan-controls-'));
  try {
    for(const dir of ['System','Configs','Data']) mkdirSync(join(root,dir));
    const file=join(root,'System','zanthp.exe');
    const db=join(root,'Data','_fb0x02.fbs');
    const original=readFileSync(process.env.ZAN_STEAM_ORIGINAL!);
    writeFileSync(file,original);
    writeFileSync(db,strings(true));
    writeFileSync(join(root,'Configs','ZanZarah-Widescreen.json'),JSON.stringify(wide));
    const mod=join(root,"Configs","ZanZarah-Overhaul.json");
    writeFileSync(mod,release);
    const plugin=join(root,'System','ZanScripts','ZanDeploy.cjs');
    mkdirSync(join(root,'System','ZanScripts'));
    writeFileSync(plugin,readFileSync(join(runtime,'ZanDeploy.cjs')));
    const cfg=join(root,'Configs','game.cfg');
    writeFileSync(cfg,stockConfig());
    const {api,launch,activate,busy,active,watchWindow}=host(root);
    busy(true);
    await activate();
    expect(existsSync(file+'.vortex-resolution.bak')).toBe(false);
    busy(false);
    const input={executable:join(root,'System','zanzarah.exe')};
    active(false);
    await launch(input);
    expect(watchWindow).not.toHaveBeenCalled();
    expect(existsSync(file+'.vortex-resolution.bak')).toBe(false);
    active(true);
    expect(await launch(input)).toBe(input);
    expect(watchWindow).toHaveBeenCalledWith(root,input.executable,expect.any(Function));
    const backup=readFileSync(file+'.vortex-resolution.bak');
    expect(backup.equals(original)).toBe(true);
    expect(readFileSync(cfg+'.vortex-bindings.bak')).toEqual(stockConfig());
    expect(readFileSync(cfg)).toEqual(controls.modernBindings(stockConfig()));
    writeFileSync(cfg,stockConfig());
    await launch(input);
    expect(readFileSync(cfg)).toEqual(stockConfig());
    const english=readFileSync(file);
    expect([0x6ce7,0x6d02,0x6cb2,0x6ccd,0x6f77,0x6f81,0x6f96,0x6fa0,0x6dda,0x6df5].map(i=>english[i]))
      .toEqual([17,31,32,30,1,13,0,57,18,16]);
    // Follow the English Jump/Fly and Change Spell rows to the native binding slots.
    for (const [row,id,update,slot] of [[0x3e38f,0x6016,0x42fae,8],[0x3e536,0x6015,0x42f98,7]]) {
      expect(original.readUInt32LE(row)).toBe(id);
      expect(original.readUInt32LE(update)).toBe(id);
      expect(original[update+12]).toBe(slot);
    }
    {
      const oldExe=Buffer.from(english);
      for(const [pos,len] of [[0x2b484,5],[0x31b8c,8],[0x31c18,6]]) original.copy(oldExe,pos,pos,pos+len);
      oldExe[0x6f77]=0; oldExe[0x6f81]=57;
      oldExe[0x6f96]=1; oldExe[0x6fa0]=13;
      const modern=controls.modernBindings(stockConfig());
      const previous=Buffer.from(modern);
      previous[140+7*12]=0; previous[148+7*12]=57;
      previous[140+8*12]=1; previous[148+8*12]=13;
      const custom=Buffer.from(previous);
      custom[148]=24;
      expect(controls.modernBindings(custom,true)).toBeUndefined();
      writeFileSync(file,oldExe);
      writeFileSync(cfg,previous);
      await launch(input);
      expect(readFileSync(file).equals(english)).toBe(true);
      expect(readFileSync(cfg)).toEqual(modern);
      expect(readFileSync(cfg+'.vortex-bindings.bak')).toEqual(stockConfig());
      expect(readFileSync(cfg+'.vortex-bindings-v2.bak')).toEqual(previous);
      writeFileSync(cfg,previous);
      await launch(input);
      expect(readFileSync(cfg)).toEqual(previous);
    }
    const {clean,flags}=controls.split(english,backup);
    expect(flags).toEqual({labels:true,invert:false,menu:true});
    expect(clean.equals(patch(original,wide,true))).toBe(true);
    expect(english.toString('hex',0x34ef,0x34f6)).toBe('c60521f45e0000');
    const hud = [0x1a5fcc,0x1a60ac,0x1a6e6c,0x1a7278,0x1a727c,0x1a7290,0x1a7294,0x1a72ac];
    expect(hud.map(p=>english.toString('hex',p,p+4))).toEqual([
      '0000103f','9a99f93e','ec51083f','713d0a3f','5c8f023f','33330b3f','1f85033f','e17a043f']);
    const mixed = compose(original,flags,['640x480',...wide.slice(1)]);
    for (const p of hud) expect(mixed.readUInt32LE(p)).toBe(original.readUInt32LE(p));
    const book=compose(clean,{...flags,tools:true,book:true},wide);
    expect(book[0x70521]).toBe(0xe8);
    expect(0x470526+book.readInt32LE(0x70522)).toBe(0x5a4945);
    expect(0x470502+book.readInt32LE(0x704fe)).toBe(0x5a3fe5);
    expect(controls.split(book,backup).clean.equals(clean)).toBe(true);
    book[0x1a3ff0]^=1;
    expect(()=>controls.split(book,backup)).toThrow();
    const previousWide=Buffer.from(english);
    const standalone=compose(original,{...flags,menu:false},wide);
    for (const pos of [0x174889,0x1748a5,0x174977]) {
      expect(original.readUInt32LE(pos)).toBe(0x5a5fcc);
      expect(mixed.readUInt32LE(pos)).toBe(original.readUInt32LE(pos));
      for (const image of [standalone,english]) {
        expect(image.readFloatLE(image.readUInt32LE(pos)-0x400000)).toBe(0.75);
        expect(image.readFloatLE(0x1a5fcc)).toBe(0.5625);
      }
      original.copy(previousWide,pos,pos,pos+4);
    }
    expect(controls.split(previousWide,backup).clean.equals(clean)).toBe(true);
    const brokenFlare=Buffer.from(english);
    brokenFlare[0x174977]^=1;
    expect(inspect(controls.split(brokenFlare,backup).clean).supported).toBe(false);
    const partial = Buffer.from(english);
    partial[hud[0]] ^= 1;
    expect(inspect(controls.split(partial,backup).clean).supported).toBe(false);
    expect(original.toString('hex',0x31996,0x3199c)).toBe('d80dfc545a00');
    expect(original.toString('hex',0x31b21,0x31b27)).toBe('d80d845b5a00');
    for (const pos of [0x31996,0x31b21]) {
      expect(english.subarray(pos,pos+6)).toEqual(Buffer.alloc(6,0x90));
      expect(english.subarray(pos+6,pos+12)).toEqual(original.subarray(pos+6,pos+12));
    }
    const oldAxes=Buffer.from(english);
    for(const [pos,len] of [[0x2b484,5],[0x31b8c,2],[0x31b90,4],[0x31c18,6]]) {
      original.copy(oldAxes,pos,pos,pos+len);
    }
    const axesMigration=controls.split(oldAxes,backup);
    expect(compose(axesMigration.clean,{...axesMigration.flags,overhaul:release},wide).equals(english)).toBe(true);
    expect(english.toString('hex',0x2b484,0x2b488)).toBe('d95e14eb');
    expect(0x2b489+english.readInt8(0x2b488)).toBe(0x2b4dc);
    expect(english[0x31b8c]).toBe(0xeb);
    expect(0x31b8e+english.readInt8(0x31b8d)).toBe(0x31bc6);
    expect(english.readUInt16LE(0x31c18)).toBe(0x0dd8);
    const pitchGain=english.readFloatLE(english.readUInt32LE(0x31c1a)-0x400000);
    const yawGain=english.readFloatLE(english.readUInt32LE(0x31bdd)-0x400000);
    expect(pitchGain).toBeCloseTo(yawGain*Math.PI/180,7);
    expect(english.subarray(0x318d8,0x31917)).toEqual(original.subarray(0x318d8,0x31917));
    const preOrbit=Buffer.from(oldAxes);
    for(const pos of [0x31996,0x31b21]) original.copy(preOrbit,pos,pos,pos+6);
    const previousOrbit=controls.split(preOrbit,backup);
    expect(compose(previousOrbit.clean,{...previousOrbit.flags,overhaul:release},wide).equals(english)).toBe(true);
    expect(english.toString('hex',0x2b108,0x2b10d)).toBe('e853bafeff');
    expect(english.toString('ascii',0x1f0a58,0x1f0a64)).toBe('Invert Amy Y');
    // Never scale a bitmap independently of the controls painted over it.
    expect(english.subarray(0x4dd09,0x4dd15)).toEqual(original.subarray(0x4dd09,0x4dd15));
    const target=(pos:number)=>pos+5+english.readInt32LE(pos+1);
    expect(target(0x28280)).toBe(0x1a3f90);
    expect(target(0x3b82d)).toBe(0x1a3fd0);
    const uiTarget=(pos:number)=>target(pos)+0x400000;
    expect(uiTarget(0x42ac9)).toBe(0x640100);
    expect(uiTarget(0x42ad9)).toBe(0x640120);
    expect(uiTarget(0x4318f)).toBe(0x640140);
    expect(uiTarget(0x422c2)).toBe(0x6402a0);
    expect(english.toString('hex',0x2112a0,0x2112a8)).toBe('8039007403c20400');
    expect(target(0x2112ac)+0x640000-0x211000).toBe(0x4222ff);
    expect(target(0x2112b1)+0x640000-0x211000).toBe(0x640149);
    expect(english.subarray(0x421f9,0x421fe)).toEqual(original.subarray(0x421f9,0x421fe));
    // The evolution overlay supplies a signed offset, not a viewport.
    expect(english.toString('hex',0x211205,0x211209)).toBe('85c07e75');
    expect(0x211209+english.readInt8(0x211208)).toBe(0x21127e);
    const previousViewport=Buffer.from(english);
    previousViewport[0x211207]=0x74;
    const viewportMigration=controls.split(previousViewport,backup);
    expect(compose(viewportMigration.clean,{...viewportMigration.flags,overhaul:release},wide).equals(english)).toBe(true);
    const previousCursor=Buffer.from(previousViewport);
    original.copy(previousCursor,0x422c2,0x422c2,0x422c7);
    expect(target(0x211120)+0x640000-0x211000).toBe(0x6402c0);
    expect(target(0x2112ed)+0x640000-0x211000).toBe(0x422345);
    expect(target(0x21126f)+0x640000-0x211000).toBe(0x508270);
    previousCursor.write('e82022deffc70568fa610000000000c3',0x211120,'hex');
    previousCursor.write('813eac645a00753e',0x211149,'hex');
    previousCursor.fill(0,0x2111b0,0x2111ce);
    previousCursor.fill(0,0x2112a0,0x211300);
    const cursorMigration=controls.split(previousCursor,backup);
    expect(compose(cursorMigration.clean,{...cursorMigration.flags,overhaul:release},wide).equals(english)).toBe(true);
    previousCursor[0x2112b0]^=1;
    expect(inspect(controls.split(previousCursor,backup).clean).supported).toBe(false);
    for(const pos of [0x15d5f1,0x15dc6d,0x1639b6]) expect(uiTarget(pos)).toBe(0x640200);
    const incomplete=Buffer.from(english);
    incomplete[0x211210]^=1;
    expect(inspect(controls.split(incomplete,backup).clean).supported).toBe(false);
    expect(target(0x1a3fd7)).toBe(0x107f80);
    expect(target(0x1a3fe0)).toBe(0x4dd09);
    // HD art must round-trip independently from Tools, Overhaul and cursor scaling.
    for(const tools of [false,true]) for(const menu of [false,true]) {
      const baseFlags={menu,tools,display:true,labels:false,invert:false};
      const plain=compose(clean,baseFlags,wide);
      for(const upscale of ['zhd000','zhd001','art']) {
        const image=compose(clean,{...baseFlags,upscale},wide);
        expect(image.readUInt32LE(0x320)).toBe(0x600);
        expect(image.toString('ascii',0x1c8244,0x1c824a)).toBe(upscale==='art'?'frm000':upscale);
        expect(image.subarray(0x211100,0x211300)).toEqual(plain.subarray(0x211100,0x211300));
        const restored=controls.split(image,backup);
        expect(restored.clean.equals(clean)).toBe(true);
        expect(restored.flags.upscale).toBe(upscale);
        expect(compose(restored.clean,{...restored.flags,upscale:undefined},wide).equals(plain)).toBe(true);
        image[0x211400]^=1;
        expect(inspect(controls.split(image,backup).clean).supported).toBe(false);
      }
    }
    const oldLayout=compose(clean,flags);
    expect(target(0x1f7c1)).toBe(0x1a4b40);
    expect(target(0x1a4b4d)).toBe(0x70c9);
    expect(target(0x1a4b5d)).toBe(0x2a601);
    expect(target(0x1a4b74)).toBe(0x1f8a9);
    const beforeLanding=Buffer.from(english);
    original.copy(beforeLanding,0x1f7c1,0x1f7c1,0x1f7c6);
    original.copy(beforeLanding,0x1a4b40,0x1a4b40,0x1a4b79);
    const upgradeLanding=controls.split(beforeLanding,backup);
    expect(compose(upgradeLanding.clean,{...upgradeLanding.flags,overhaul:release},wide).equals(english)).toBe(true);
    const damagedLanding=Buffer.from(english);
    damagedLanding[0x1a4b40]^=1;
    expect(inspect(controls.split(damagedLanding,backup).clean).supported).toBe(false);
    const beforeTab=Buffer.from(english);
    for (const pos of [0x27d6d,0x27f0f]) {
      expect(original[pos]).toBe(21);
      expect(english[pos]).toBe(27);
      expect(target(pos+1)).toBe(0x7099);
      beforeTab[pos]=original[pos];
    }
    const migratedTab=controls.split(beforeTab,backup);
    expect(compose(migratedTab.clean,{...migratedTab.flags,overhaul:release},wide).equals(english)).toBe(true);
    expect(english.toString('hex',0x2b7b0,0x2b7b4)).toBe('6a185a90');
    const previousBanner=Buffer.from(english);
    for (const [at,n] of [[0x2b7b0,4],[0x2b90e,6],[0x2ccb8,6]]) {
      if (n===6) expect(english.readUInt32LE(at+1)/2).toBe(124);
      original.copy(previousBanner,at,at,at+n);
    }
    const beforeBanner=controls.split(previousBanner,backup);
    expect(compose(beforeBanner.clean,{...beforeBanner.flags,overhaul:release},wide).equals(english)).toBe(true);
    const damagedBanner=Buffer.from(english);
    damagedBanner[0x2ccb9]^=1;
    expect(inspect(controls.split(damagedBanner,backup).clean).supported).toBe(false);
    expect(oldLayout.readUInt32LE(0x258)).toBe(0xc00);
    expect(target(0x2a3fb)).toBe(0x1a4b80);
    expect(english.readFloatLE(0x1a4bbc)).toBeCloseTo(1.6,6);
    const previousSprint=Buffer.from(english);
    previousSprint.writeFloatLE(1.5,0x1a4bbc);
    const prior=controls.split(previousSprint,backup);
    expect(compose(prior.clean,{...prior.flags,overhaul:release},wide).equals(english)).toBe(true);
    expect(original.toString('hex',0x2a3fb,0x2a400)).toBe('e860010000');
    const damagedSprint=Buffer.from(english);
    damagedSprint[0x1a4b80]^=1;
    expect(inspect(controls.split(damagedSprint,backup).clean).supported).toBe(false);
    expect(target(0x1f9ad)).toBe(0x1a4ae0);
    expect(target(0x62d42)).toBe(0x1a4a40);
    expect(target(0x65194)).toBe(0x1a4a60);
    const partialKeyboard=Buffer.from(english);
    partialKeyboard[0x1a4ae0]^=1;
    expect(inspect(controls.split(partialKeyboard,backup).clean).supported).toBe(false);
    expect(target(0x61bcb)).toBe(0x1a4620);
    expect(target(0x604bc)).toBe(0x1a4700);
    expect(english.readUInt32LE(0x6e547)).toBe(0x46e500);
    expect(english.readUInt32LE(0x6e543)).toBe(original.readUInt32LE(0x6e543));
    expect(english.readUInt32LE(0x1a47db)).toBe(0x5a4880);
    expect(english.readUInt32LE(0x1a4828)).toBe(0x61fa56);
    expect(english.readUInt32LE(0x1a4851)).toBe(0x61fa56);
    const savedCfg=readFileSync(cfg);
    rmSync(mod);
    await launch(input);
    const display=readFileSync(file);
    expect(display.readUInt32LE(0x6e547)).toBe(0x46e51d);
    for(const pos of [0x2a3fb,0x1f9ad,0x61bcb,0x604bc,0x11078,0x280a8,0x31996,0x3f971,0x422ee])
      expect(display.subarray(pos,pos+5)).toEqual(original.subarray(pos,pos+5));
    for(const pos of [0x42ac9,0x422c2,0x4318f,0x17c59])
      expect(display.subarray(pos,pos+5)).toEqual(english.subarray(pos,pos+5));
    expect(controls.split(display,backup).clean.equals(clean)).toBe(true);
    expect(readFileSync(cfg)).toEqual(savedCfg);
    const bad=Buffer.from(controls.overhaul);
    bad[100]^=1;
    writeFileSync(mod,bad);
    await launch(input);
    expect(readFileSync(file).equals(display)).toBe(true);
    writeFileSync(mod,release);
    await launch(input);
    expect(readFileSync(file).equals(english)).toBe(true);
    expect(original.toString('hex',0x11078,0x1107e)).toBe('5f33c05eeb0e');
    expect(original.readUInt32LE(0x1102c)).toBe(1198);
    expect(english.subarray(0x10e86,0x11078)).toEqual(original.subarray(0x10e86,0x11078));
    expect(target(0x11078)).toBe(0x1a4510);
    expect(target(0x1a4537)).toBe(0x1108c);
    expect(english.readUInt32LE(0x1a4514)).toBe(0x5a5310);
    expect(english.readUInt32LE(0x1a452c)).toBe(0xf5);
    const previousInteract=Buffer.from(english);
    for(const pos of [0x280a8,0x2814f,0x2b40b]) {
      expect(original.toString('hex',pos-2,pos)).toBe('6a06');
      expect(pos+5+original.readInt32LE(pos+1)).toBe(0x7099);
      expect(target(pos)).toBe(0x1a4280);
      original.copy(previousInteract,pos,pos,pos+5);
    }
    expect(target(0x1a4285)).toBe(0x7099);
    expect(target(0x1a42c5)).toBe(0x17a6a);
    expect(english[0x1a42b8]).toBe(0x21);
    for(const pos of [0x2b07c,0x2b099,0x1fb7c,0x1fbe4,0x7099,0x70c9])
      expect(english.subarray(pos,pos+5)).toEqual(original.subarray(pos,pos+5));
    original.copy(previousInteract,0x1a4280,0x1a4280,0x1a4300);
    const beforeInteract=controls.split(previousInteract,backup);
    expect(compose(beforeInteract.clean,{...beforeInteract.flags,overhaul:release},wide).equals(english)).toBe(true);
    const previousLaunch=Buffer.from(english);
    for(const image of [previousLaunch,oldLayout]) {
      for(const [at,n] of [[0x2a3fb,5],[0x1f9ad,6],[0x62d42,5],[0x65194,10],[0x1a4a00,0x200]])
        original.copy(image,at,at,at+n);
      for(const [at,to] of [[0x3f971,0x1a3eb3],[0x3fa0d,0x1a3ed3],[0x3fae9,0x1a3f00],[0x422ee,0x1a3f4e],[0x604bc,0x1a4378]])
        image.writeInt32LE(to-at-5,at+1);
      for(const [at,n] of [[0x3fb2f,5],[0x61bcb,5],[0x6e547,4],[0x1a4540,0x3a0]])
        original.copy(image,at,at,at+n);
      image.writeUInt32LE(0x510,0x258);
      original.copy(image,0x11078,0x11078,0x1107e);
      original.copy(image,0x1a4510,0x1a4510,0x1a4540);
    }
    const beforeLauncher=controls.split(previousLaunch,backup);
    expect(compose(beforeLauncher.clean,{...beforeLauncher.flags,overhaul:release},wide).equals(english)).toBe(true);
    const backSites=[0x3247c,0x422d2,0x53055,0x55ed4,0x56c43,0x574df,0x59091,0x5d806,
      0x5e105,0x5f4c5,0x604bc,0x6e410,0x6ed93,0x70488,0x74715];
    for (const [index,site] of backSites.entries()) {
      expect(site+5+original.readInt32LE(site+1)).toBe(0x70f1);
      const at=site===0x604bc ? 0x1a4378 : target(site);
      expect(at).toBe(0x1a4300+12*index);
      expect(target(at+6)).toBe(0x1a4400);
      original.copy(oldLayout,site,site,site+5);
    }
    // Each stub pushes two arguments and jumps. Drop them before returning.
    expect(english.toString('hex',0x1a4502,0x1a4507)).toBe('6183c408c3');
    expect(original.toString('hex',0x62475,0x62478)).toBe('8b4e08');
    expect(english.toString('hex',0x62475,0x62477)).toBe('5beb');
    expect(0x62478+english.readInt8(0x62477)).toBe(0x6248f);
    expect(original.readUInt32LE(0x6249a)).toBe(500);
    expect(english.readUInt32LE(0x6249a)).toBe(1);
    expect(original.readUInt32LE(0x61bf3)).toBe(13);
    expect(english.readUInt32LE(0x61bf3)).toBe(original.readUInt32LE(0x5f4f3));
    const withScreens=Buffer.from(english);
    for(const [p,n] of [[0x62475,3],[0x6249a,4],[0x61bf3,1]]) original.copy(withScreens,p,p,p+n);
    const beforeSkip=controls.split(withScreens,backup);
    expect(compose(beforeSkip.clean,{...beforeSkip.flags,overhaul:release},wide).equals(english)).toBe(true);
    const partialBack=Buffer.from(english);
    partialBack[0x1a4410]^=1;
    expect(inspect(controls.split(partialBack,backup).clean).supported).toBe(false);
    original.copy(oldLayout,0x1a4300,0x1a4300,0x1a4510);
    oldLayout.writeUInt32LE(0x280,0x258);
    expect(controls.split(oldLayout,backup).flags).toEqual(flags);
    expect(oldLayout.toString('ascii',0x1a4260,0x1a4279)).toBe('..\\Configs\\InvertAmyY.cfg');
    for (const [pos,entry] of [[0x1a3f29,0x1a4100],[0x1a3f73,0x1a4120],[0x1a3f81,0x1a4140]]) {
      expect(pos+5+oldLayout.readInt32LE(pos+1)).toBe(entry);
    }
    const damagedPreference=Buffer.from(english);
    damagedPreference[0x1a4180]^=1;
    expect(inspect(controls.split(damagedPreference,backup).clean).supported).toBe(false);
    // Migrate the original in-memory-only menu.
    original.copy(oldLayout,0x258,0x258,0x25c);
    original.copy(oldLayout,0x1a4100,0x1a4100,0x1a4280);
    for(const pos of [0x1a3f29,0x1a3f73]) oldLayout.write('8a0d54fa6100',pos,'hex');
    oldLayout.write('d9410c803d',0x1a3f81,'hex');
    for(const pos of [0x34ef,...hud]) english.copy(oldLayout,pos,pos,pos+(pos===0x34ef?7:4));
    const nativeSettings=controls.split(oldLayout,backup);
    expect(compose(nativeSettings.clean,{...nativeSettings.flags,overhaul:release},wide).equals(english)).toBe(true);
    for(const pos of [0x28280,0x3b82d,0x42ac9]) original.copy(oldLayout,pos,pos,pos+5);
    original.copy(oldLayout,0x1a3fd0,0x1a3fd0,0x1a3fe5);
    oldLayout.writeUInt32LE(0x1a2fc9,0x230);
    oldLayout.write('e982621500',0x4dd09,'hex');
    const migrated=controls.split(oldLayout,backup);
    expect(compose(migrated.clean,{...migrated.flags,overhaul:release},wide).equals(english)).toBe(true);
    expect(english.readInt32LE(0x2b47c)+0x2b480).toBe(0x1a3f81);
    expect(english.readInt32LE(0x1a3fb2)+0x1a3fb6).toBe(0x107f80);
    expect(english.readInt32LE(0x1a3fb7)+0x1a3fbb).toBe(0x108270);
    expect(english[0x1a3f17]).toBe(36);
    expect(english[0x1a3f48]).toBe(56);
    const trigger=(event:string)=>api.onAsync.mock.calls.find(args=>args[0]===event)![1]('test');
    writeFileSync(db,strings(false));
    await trigger('did-deploy');
    expect(controls.split(readFileSync(file),backup).flags).toEqual({...flags,labels:false});
    writeFileSync(db,strings(true));
    await trigger('did-purge');
    expect(readFileSync(file).equals(english)).toBe(true);
    expect(api.sendNotification).not.toHaveBeenCalled();
    rmSync(plugin);
    await trigger('did-purge');
    expect(readFileSync(file).equals(display)).toBe(true);
    writeFileSync(plugin,'throw Error("unverified adapter must never run")');
    await launch(input);
    expect(readFileSync(file).equals(display)).toBe(true);
    expect(api.sendNotification).not.toHaveBeenCalled();
    expect(existsSync(file+'.vortex-adapter.bak')).toBe(false);
    writeFileSync(plugin,readFileSync(join(runtime,'ZanDeploy.cjs')));
    const previous=compose(clean,{invert:true});
    writeFileSync(file,previous);
    await launch(input);
    expect(controls.split(readFileSync(file),backup).flags.invert).toBe(true);
    const changed=readFileSync(file);
    changed[0x1a3ea0]^=1;
    writeFileSync(file,changed);
    await launch(input);
    expect(api.sendNotification).toHaveBeenCalled();
    expect(readFileSync(file).equals(changed)).toBe(true);
  } finally { rmSync(root,{recursive:true,force:true}); }
});

it('uses native monitor resolution and keeps all slots widescreen without Foundation',()=>{
  const {desktopModes}=native('./resolution');
  expect(desktopModes(2560,1440)).toEqual(wide);
  expect(desktopModes(1920,1080).every((s:string)=>{const [w,h]=s.split('x').map(Number);return w*9===h*16})).toBe(true);
  expect(desktopModes(3840,2160).at(-1)).toBe('3840x2160');
  expect(desktopModes(0,0)).toBeUndefined();
});

it.skipIf(!process.env.ZAN_STEAM_ORIGINAL)('composes the Foundation preset alongside English key names without overwriting them',()=>{
  const src=readFileSync(join(runtime,'ZanDeploy.cjs'),'utf8').split('const deployModule=')[0];
  const engine=runInThisContext('(function(require){'+src+'\nreturn controlsModule;})')(native);
  const original=readFileSync(process.env.ZAN_STEAM_ORIGINAL!);
  const preset=Buffer.from('{"preset":"ux"}');
  expect(engine.acceptsPreset(preset)).toBe(true);
  expect(engine.acceptsPreset(Buffer.from('{"preset":"ux","patches":[]}'))).toBe(false);
  for(const modes of [stock,wide]) for(const labels of [false,true]) {
    const base=patch(original,modes,true);
    const flags={tools:true,menu:true,labels,display:true,overhaul:preset};
    const image=controls.compose(base,flags,modes,engine);
    for(const tools of [false,true]) {
      const plain=controls.compose(base,{tools,menu:false,display:true,labels},modes);
      expect(plain.subarray(0x621ca,0x621ca+49)).toEqual(image.subarray(0x621ca,0x621ca+49));
      expect(controls.split(plain,original).clean.equals(base)).toBe(true);
    }
    if(labels) {
      const noUx=controls.compose(base,{...flags,menu:false},modes,engine);
      expect(image.subarray(0x1c2200,0x1c2ef0).equals(noUx.subarray(0x1c2200,0x1c2ef0))).toBe(true);
      expect(image.readUInt32LE(0x212690)).toBe(0x5c2ef0);
    }
    const result=controls.split(image,original);
    expect(result.flags.labels).toBe(labels);
    expect(result.clean.equals(base)).toBe(true);
  }
});
