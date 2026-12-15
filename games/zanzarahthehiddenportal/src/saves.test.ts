import { it, expect, vi, afterEach } from 'vitest';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { mkdir, mkdtemp, writeFile, readFile, rm, copyFile } from 'node:fs/promises';

const load = createRequire(join(import.meta.dirname,'../dist/index.js'));
const config = load('./save-game-config');
const { createSaveGameOperations } = load('./save-game-operations');
const { watch, tail } = load('./diagnostics');
const roots:string[] = [];
afterEach(async () => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  for (const root of roots.splice(0)) await rm(root,{recursive:true,force:true});
});

async function setup() {
  const root = await mkdtemp(join(tmpdir(),'zan-save-'));
  roots.push(root);
  const closed = vi.fn();
  const cfg = config(()=>root,closed);
  const ops = createSaveGameOperations(cfg,root,root);
  const live = join(root,'Save'), pack = join(root,'pack','Save');
  await mkdir(live);
  await mkdir(pack,{recursive:true});
  const name = '_0000.dat';
  const file = join(live,name);
  const bytes = Buffer.alloc(128);
  bytes.writeUInt32LE(8);
  bytes.write('Funatics',4);
  bytes.writeUInt32LE(10,28);
  bytes.writeUInt32LE(5,42);
  bytes.writeUInt32LE(3,59);
  bytes.write('Amy',63);
  bytes.writeUInt32LE(8,74);
  bytes.writeUInt32LE(2800,78);
  bytes.writeUInt32LE(1,86);
  bytes.writeUInt32LE(7,90);
  bytes.write('sc_2800',94);
  await writeFile(file,bytes);
  return {ops,cfg,root,closed,file,live,pack,name,bytes};
}

it.skipIf(!process.env.ZAN_STEAM_ORIGINAL)('reads the current Steam slot independently of the London fixture',async()=>{
  const {ops,cfg,file,name}=await setup();
  await copyFile(join(dirname(process.env.ZAN_STEAM_ORIGINAL!),'..','Save',name),file);
  const bytes=await readFile(file);
  let pos=28;
  for (const extra of [0,8,0]) pos+=4+bytes.readUInt32LE(pos)+extra;
  expect(bytes.readUInt32LE(pos+8)).toBe(8);
  const scene=bytes.readUInt32LE(pos+12);
  const {liveSaves}=await ops.scanLive();
  expect(liveSaves).toHaveLength(1);
  expect(liveSaves[0].progress.scene).toBe(scene);
  if ([2411,3200,3201,3202].includes(scene)) expect(cfg.formatProgress(liveSaves[0].progress)).toMatch(/^Endeva/);
});

it('reads Steam metadata, skips unrelated files and scans installed packs and folders',async()=>{
  const {ops,cfg,live,pack,name,file} = await setup();
  await copyFile(file,join(live,'header.dat'));
  await writeFile(join(live,'_0001.dat'),Buffer.alloc(500));
  await copyFile(file,join(pack,name));
  const {accounts,liveSaves} = await ops.scanLive();
  expect(accounts[0].path).toBe(live);
  expect(liveSaves).toHaveLength(1);
  const row = {...liveSaves[0],kind:'live',unit:'ZanZarah · Save'};
  expect(cfg.formatProgress(row.progress)).toMatch(/^London/);
  expect(cfg.formatProgress(row.progress)).not.toContain('Amy');
  expect(cfg.formatUnit(row)).toBe('Amy');
  expect(cfg.formatUnit(row,(key:string)=>load('./locales/ru.json')[key])).toBe('Эми');
  expect(cfg.formatUnit({...row,kind:'profile',unit:'Profile A'})).toBe('Amy · Profile A');
  expect(cfg.formatUnit({...row,kind:'mod',unit:'Pack A'})).toBe('Amy · Pack A');
  expect(cfg.formatUnit({...row,progress:undefined})).toBe(row.unit);
  expect(liveSaves[0].sourceName).toBeUndefined();
  const mods = await ops.scanInstalledSaveMods({sample:{mod:{},installPath:dirname(pack)}});
  expect(mods[0].files[0].name).toBe(name);
  await ops.addAccount(pack);
  expect((await ops.scanLive()).liveSaves).toHaveLength(2);
  await ops.forgetAccount(pack);
  expect((await ops.scanLive()).liveSaves).toHaveLength(1);
  await expect(ops.importFromPath(join(live,'_0001.dat'),'a',{chooseVersion:async()=>'pc'})).rejects.toThrow(/Funatics/);
});

it('detects Steam from Vortex or the matching library manifest only',async()=>{
  const {root,live,closed,pack} = await setup();
  const cfg = config(()=>root,closed,()=> 'steam');
  const ops = createSaveGameOperations(cfg,root,root);
  await ops.addAccount(pack);
  const {accounts,liveSaves} = await ops.scanLive();
  expect(accounts.map((a:any)=>a.sourceName)).toEqual(['Steam',undefined]);
  expect(liveSaves[0].sourceName).toBe('Steam');
  await ops.copyToProfile(liveSaves,'test');
  expect((await ops.readProfileSaves([{id:'test',name:'Test'}]))[0].sourceName).toBeUndefined();
  const manual = config(()=>root,closed).adapter;
  expect(await manual.liveStore(live)).toBeUndefined();
  const saves = join(root,'common','ZanZarah','Save');
  const manifest = join(root,'appmanifest_384570.acf');
  for (const [app,dir,result] of [['1','ZanZarah',undefined],['384570','Other',undefined],['384570','ZanZarah','Steam']]) {
    await writeFile(manifest,'"appid" "'+app+'" "installdir" "'+dir+'"');
    expect(await manual.liveStore(saves)).toBe(result);
  }
  expect(await config(()=>root,closed,()=> 'gog').adapter.liveStore(saves)).toBeUndefined();
});

it('reads inventory after scene changes and distinguishes story milestones from map progress',async()=>{
  const {cfg,bytes} = await setup();
  const {parse} = load('./progress');
  const word = (n:number) => {const b=Buffer.alloc(4);b.writeUInt32LE(n);return b;};
  const text = (s:string) => Buffer.concat([word(s.length),Buffer.from(s)]);
  const card = (type:number,id:number) => Buffer.concat([word((id<<16)|(type<<8)),Buffer.alloc(8),word(1),Buffer.alloc(1)]);
  bytes.writeUInt32LE(38,70);
  bytes.writeUInt32LE(231,78);
  const save = (...ids:number[]) => Buffer.concat([
    bytes.subarray(0,101),word(2),word(2),Buffer.alloc(8),word(5),Buffer.alloc(20),
    word(ids.length+3),card(1,1),Buffer.alloc(8),card(2,7),Buffer.alloc(88),text('One'),
    card(2,7),Buffer.alloc(88),text('Two'),...ids.map(id=>card(0,id)),
    word(1),word(6),word(49),Buffer.alloc(49*8+4),
  ]);
  const p = parse(save(54,56,56,47));
  expect(cfg.formatProgress(p)).toBe('Tiralin · Elemental keys 2/4 · Fairies 2');
  expect(cfg.formatProgressDetails(p)).toContain('Map 38%');
  expect(p.pixies).toBe(6);
  expect(cfg.formatProgress(parse(save(54,71)))).toContain('Bone keys 1/3');
  expect(parse(save(54).subarray(0,-1)).fairies).toBeUndefined();
  bytes.writeUInt32LE(400,78);
  expect(cfg.formatProgress(parse(save(71,72,73)))).toContain('Dark Cathedral reached');
  bytes.writeUInt32LE(3012,78);
  expect(cfg.formatProgress(parse(save()))).toContain('Scene 3012');
  const ru=load('./locales/ru.json');
  expect(cfg.formatProgress(p,(k:string,v:any)=>ru[k].replace('{{total}}',v?.total))).toBe('Тиралин · Ключи стихий 2/4 · Фей 2');
});

it('imports archives, protects live slots and round trips profile history',async()=>{
  const {ops,closed,file,bytes,root,name} = await setup();
  const original = await readFile(file);
  const {accounts,liveSaves} = await ops.scanLive();
  expect((await ops.copyToProfile(liveSaves,'a')).copied).toBe(1);
  expect((await ops.copyToProfile(liveSaves,'a')).duplicates).toBe(1);
  const profiles = [{id:'a',name:'A'}];
  const rows = await ops.readProfileSaves(profiles);
  const exported = await ops.exportSaves(rows,root);
  expect((await ops.importFromPath('archive.zip','b',{extractArchive:async(_:string,dest:string)=>{
    const saves=await config(()=>root,closed).adapter.collectSaveFiles(exported);
    await copyFile(saves[0].path,join(dest,name));
  }})).copied).toBe(1);
  const prepare = () => ops.prepareRestore(rows,accounts[0],'a');
  const stale = await prepare();
  bytes[127]=42;
  await writeFile(file,bytes);
  await expect(ops.restore(stale)).rejects.toThrow(/changed/);
  closed.mockRejectedValueOnce(Error('busy'));
  await expect(ops.restore(await prepare())).rejects.toThrow('busy');
  expect(await readFile(file)).toEqual(bytes);
  expect((await ops.restore(await prepare())).imported).toBe(1);
  expect(await readFile(file)).toEqual(original);
  expect((await ops.restore(await prepare())).duplicates).toBe(1);
  const history=await ops.readProfileSaves(profiles);
  expect(history).toHaveLength(2);
  await expect(ops.prepareRestore(history,accounts[0],'a')).rejects.toThrow(/one backup/);
  await rm(file);
  expect((await ops.restore(await prepare())).imported).toBe(1);
  expect(await readFile(file)).toEqual(original);
});

it('detects native crash traces without reporting stale events',async()=>{
  const {root}=await setup();
  const {traces}=load('./diagnostics');
  await mkdir(join(root,'System'));
  await writeFile(join(root,'System','Trace_0.log'),'zanthp.exe caused a EXCEPTION_ACCESS_VIOLATION in module binkw32.dll');
  expect(await traces(root,0)).toHaveLength(1);
  expect(await traces(root,Date.now()+1000)).toHaveLength(0);
});

it('limits log tails and only alerts on a reported game fault after exit',async()=>{
  const {root,file} = await setup();
  await writeFile(file,'x'.repeat(8000)+'end');
  expect(await tail(file)).toBe('x'.repeat(4093)+'end');
  vi.useFakeTimers();
  const api = {onStateChange:vi.fn(),sendNotification:vi.fn()};
  const query = vi.fn().mockResolvedValueOnce([]).mockResolvedValueOnce([{id:1000}]);
  watch(api,()=>true,()=>root,(key:string)=>key,vi.fn(),query,async()=>[]);
  const change = api.onStateChange.mock.calls[0][1];
  for (const count of [0,1]) {
    const running = {'zanthp.exe':{pid:1}};
    change({},running);
    change(running,{});
    await vi.advanceTimersByTimeAsync(6100);
    expect(api.sendNotification).toHaveBeenCalledTimes(count);
  }
});

it('shows one native crash summary and opens logs only on explicit selection',async()=>{
  vi.useFakeTimers();
  const box=vi.fn().mockResolvedValueOnce({response:0}).mockResolvedValueOnce({response:1})
    .mockRejectedValueOnce(Error('bridge unavailable'));
  vi.stubGlobal('window',{api:{dialog:{showMessageBox:box}}});
  const api={onStateChange:vi.fn(),sendNotification:vi.fn()};
  const open=vi.fn();
  const query=vi.fn().mockResolvedValue([{app:'zanthp.exe',id:1000,code:'c0000005'}]);
  const traces=vi.fn().mockResolvedValueOnce([{name:'Trace_0.log',text:'zanthp.exe caused a EXCEPTION_ACCESS_VIOLATION\r\nEAX=secret'}]).mockResolvedValue([]);
  watch(api,()=>true,()=>'game',(k:string)=>'tr '+k,open,query,traces);
  const change=api.onStateChange.mock.calls[0][1];
  const run={'zanthp.exe':{pid:1}};
  for(let i=0;i<3;i++){
    change({},run); change(run,{});
    await vi.advanceTimersByTimeAsync(6100);
  }
  expect(box).toHaveBeenCalledTimes(3);
  expect(api.sendNotification).toHaveBeenCalledTimes(3);
  expect(open).toHaveBeenCalledTimes(1);
  expect(query).toHaveBeenCalledTimes(2);
  expect(box.mock.calls[0][0]).toMatchObject({type:'error',cancelId:1,defaultId:1,
    buttons:['tr Game logs','tr Close'],detail:'Trace_0.log · zanthp.exe caused a EXCEPTION_ACCESS_VIOLATION'});
  expect(box.mock.calls[1][0].detail).toContain('c0000005');
  change({},run); change(run,{}); change({},run);
  await vi.advanceTimersByTimeAsync(6100);
  expect(box).toHaveBeenCalledTimes(3);
});

it('backs up and restores position and per-mod state as a single save unit',async()=>{
  const {ops,live,bytes,root,file}=await setup();
  const sha=(b:Buffer)=>load('node:crypto').createHash('sha256').update(b).digest();
  const fnv=(b:Buffer)=>b.reduce((n,x)=>Math.imul(n^x,0x1000193),0x811c9dc5)>>>0;
  const pos=Buffer.alloc(44);
  pos.write('ZP01');pos.writeUInt32LE(fnv(bytes),4);pos.writeFloatLE(1,36);pos.writeUInt32LE(fnv(pos.subarray(0,40)),40);
  const state=(n:number)=>{
    const body=Buffer.from('0100000001000000610100000001000000010000006b0100000031','hex');
    body[body.length-1]=n;
    return Buffer.concat([Buffer.from('ZMS1'),sha(bytes),sha(Buffer.concat([sha(bytes),body])),body]);
  };
  const mod=join(live,'_0000.zmod'),position=join(live,'_0000.zpos');
  const before=await ops.scanLive();
  await ops.copyToProfile(before.liveSaves,'old');
  await writeFile(mod,state(49));await writeFile(position,pos);
  await writeFile(join(live,'ZanGlobals.zmod'),'untouched');
  const {liveSaves,accounts}=await ops.scanLive();
  expect(liveSaves[0].members).toEqual(['_0000.dat','_0000.zpos','_0000.zmod']);
  await ops.copyToProfile(liveSaves,'a');
  const rows=await ops.readProfileSaves([{id:'a',name:'A'}]);
  const exported=await ops.exportSaves(rows,root);
  expect((await config(()=>root,async()=>{}).adapter.collectSaveFiles(exported))[0].members).toHaveLength(3);
  const prepare=()=>ops.prepareRestore(rows,accounts[0],'a');
  const stale=await prepare();
  await writeFile(mod,state(50));
  await expect(ops.restore(stale)).rejects.toThrow(/changed/);
  expect((await ops.restore(await prepare())).imported).toBe(1);
  expect(await readFile(mod)).toEqual(state(49));
  expect((await ops.readProfileSaves([{id:'a',name:'A'}]))).toHaveLength(2);
  const old=await ops.readProfileSaves([{id:'old',name:'Old'}]);
  await ops.restore(await ops.prepareRestore(old,accounts[0],'a'));
  for(const p of [mod,position])await expect(readFile(p)).rejects.toThrow(/ENOENT/);
  await ops.restore(await prepare());
  expect(await readFile(position)).toEqual(pos);
  expect(await readFile(file)).toEqual(bytes);
  expect(await readFile(join(live,'ZanGlobals.zmod'),'utf8')).toBe('untouched');
  await writeFile(mod,'truncated');
  await expect(prepare()).rejects.toThrow(/Invalid ZanZarah/);
  expect(await readFile(mod,'utf8')).toBe('truncated');
});
it('chains and reverses the save service only on supported images',()=>{
  const hooks=load('./state-hooks.js');
  const base=Buffer.alloc(0x212000);
  base.writeUInt16LE(8,0x136);
  const header=0x228+6*40;
  base.write('.zdraw',header);
  base.writeUInt32LE(0x240000,header+12);base.writeUInt32LE(0x211000,header+20);
  base.write('e8177fffff',0x20e19,'hex');base.write('e86b7dffff',0x20fc5,'hex');base.write('e815fffbff',0x610e4,'hex');
  const hooked=hooks.install(base);
  expect(hooks.remove(hooked).equals(base)).toBe(true);
  hooked[0x211b10]^=1;
  expect(()=>hooks.remove(hooked)).toThrow();
  base[0x610e4]=0;
  expect(()=>hooks.install(base)).toThrow();
});

