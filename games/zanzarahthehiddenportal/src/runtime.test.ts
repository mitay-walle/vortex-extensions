import { it, expect, vi } from 'vitest';
it('matches only the faulting engine session and preserves millisecond timing',()=>{
  const {timeline}=createRequire(join(import.meta.dirname,'../dist/index.js'))('./diagnostics');
  const text='zanthp.exe caused a EXCEPTION_ACCESS_VIOLATION in module <UNKNOWN> at 0023:511A7500';
  const trace={date:new Date(10000),text};
  const rows=[
    {time:new Date(8000),pid:7,event:'player.scene',value:'sc_2411'},
    {time:new Date(9000),pid:8,event:'player.menu',previous:0,value:9},
    {time:new Date(9808),pid:7,event:'player.menu',previous:0,value:2},
    {time:new Date(10000).toISOString(),pid:7,event:'game.debug',text},
  ].map(e=>({...e,time:new Date(e.time).toISOString()}));
  expect(timeline(trace,rows,String)).toEqual(['Before the crash · PID 7','−2000 ms · sc_2411','−192 ms · Menu 0 → 2']);
  expect(timeline({...trace,date:new Date(20000)},rows,String)).toEqual([]);
  expect(timeline({...trace,text:text+'!'},rows,String)).toEqual([]);
});
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { readdir, mkdir, mkdtemp, writeFile, readFile, rm, appendFile, utimes } from 'node:fs/promises';

const { journal, watch } = createRequire(join(import.meta.dirname,'../dist/index.js'))('./diagnostics');
it('records Vortex launches without Studio, excludes stale lines and rotates locally',async()=>{
  const root=await mkdtemp(join(tmpdir(),'zan-runtime-'));
  const log=journal(root);
  vi.useFakeTimers();
  try {
    const source=join(root,'System','Logs','LOGFILE.TXT');
    await mkdir(join(root,'System','Logs'),{recursive:true});
    await writeFile(source,'stale\n');
    await utimes(source,1,1);
    const api={onStateChange:vi.fn()};
    watch(api,()=>true,()=>root,String,vi.fn(),async()=>[],async()=>[],log);
    const change=api.onStateChange.mock.calls[0][1];
    const game={'zanthp.exe':{pid:45}};
    change({},game);
    const contents=()=>readFile(log.file,'utf8');
    await vi.waitFor(async()=>expect(await contents()).toContain('baseline'));
    await appendFile(source,'fresh\n');
    change(game,{});
    await vi.waitFor(async()=>expect(await contents()).toContain('"exit"'));
    await vi.advanceTimersByTimeAsync(6100);
    await log.record('done');
    const text=await contents();
    for(const word of ['start','fresh','exit','crash-check','"pid":45']) expect(text).toContain(word);
    expect(text).not.toContain('stale');
    await writeFile(log.file,Buffer.alloc(2097152));
    await log.record('rotated');
    expect(await contents()).toContain('rotated');
    expect((await readFile(log.file+'.1')).length).toBe(2097152);
  } finally {vi.useRealTimers();await rm(root,{recursive:true,force:true});}
});

it('associates the duel exit stack with its own launch snapshot only',async()=>{
  const {scriptSummary,traceKey,contexts}=createRequire(join(import.meta.dirname,'../dist/index.js'))('./diagnostics');
  const trace={date:new Date(1000),text:'zanthp.exe caused a EXCEPTION_ACCESS_VIOLATION in module zanthp.exe at 0023:0040717C\r\n\r\n0023:0040717C (...) zanthp.exe\r\n0023:00465381 (...) zanthp.exe\r\n0023:004431EC (...) zanthp.exe'};
  const items=[{npc:'Goblin',mod:'test',version:'1.0.1',uid:'B517A5B4',file:'test.json',line:20,arena:'20',mode:'0'}];
  const summary=scriptSummary(trace,items,String).join('\n');
  expect(summary).toContain('Line 20 · fight.20.SingleOpponent');
  expect(summary).toContain('Goblin');
  const second={...trace,text:trace.text.replaceAll('0040717C','00469759')};
  const duel23=scriptSummary(second,[{...items[0],arena:'23',version:'1.0.3'}],String).join('\n');
  expect(duel23).toContain('Line 20 \u00b7 fight.23.SingleOpponent');
  expect(duel23).toContain('without a world trigger');
  expect(scriptSummary({...trace,text:trace.text.replace('0040717C','00469759')},items,String).join(' ')).not.toMatch(/retreat|Goblin|fight\./i);
  expect(scriptSummary({...second,text:second.text.replace('004431EC','004431ED')},items,String).join(' ')).not.toMatch(/retreat|Goblin|fight\./i);
  expect(scriptSummary({...trace,text:trace.text.replace('00465381','00465382')},items,String).join(' ')).not.toMatch(/retreat|Goblin|fight\./i);
  const dir=await mkdtemp(join(tmpdir(),'zan-context-'));
  try{
    const log=journal(dir);
    await log.record('script-context',{root:dir,items,trace:traceKey(trace)});
    const index=await contexts(log.file,dir);
    expect(index.get(traceKey(trace))).toEqual(items);
    expect(index.has(traceKey({...trace,date:new Date(1001)}))).toBe(false);
    expect((await contexts(log.file,dir+'2')).size).toBe(0);
  }finally{await rm(dir,{recursive:true,force:true});}
});

it('keeps only the final five dispatched steps of this launch in the summary',async()=>{
  const {commands,commandLines}=createRequire(join(import.meta.dirname,'../dist/index.js'))('./diagnostics');
  const dir=await mkdtemp(join(tmpdir(),'zan-commands-'));
  try{
    await mkdir(join(dir,'System'));
    const record=(n:number,s:string)=>new Date(1000+n).toISOString()+' 123 '+s+'\r\n';
    const log=Array.from({length:8},(_,n)=>record(n,'ABCD1234 '+(n+1)+' setCamera.'+n)).join('')+
      record(8,'ABCD1234 9 fight.23.0')+record(9,'retreat trigger=-1')+record(10,'12345678 1 exit');
    await writeFile(join(dir,'System','ZanCommands.log'),log);
    const rows=await commands(dir,1002,1009);
    expect(rows).toHaveLength(5);
    expect(rows[0].line).toBe('6');
    const text=commandLines(rows,String).join('\n');
    expect(text).toContain('fight.23.SingleOpponent');
    expect(text).toContain('No world trigger');
    expect(text).not.toContain('exit');
    expect(await commands(dir,1011,2000)).toEqual([]);
  }finally{await rm(dir,{recursive:true,force:true});}
});

it('opens diagnostics in System and includes nonempty runtime and legacy logs',async()=>{
  const root=await mkdtemp(join(tmpdir(),'zan-details-'));
  const {show}=createRequire(join(import.meta.dirname,'../dist/index.js'))('./diagnostics');
  try {
    const dir=join(root,'System');
    await mkdir(join(dir,'Logs'),{recursive:true});
    await writeFile(join(dir,'Logs','LOGFILE.TXT'),'');
    await writeFile(join(dir,'Logs','USERLOG.TXT'),'legacy message');
    await writeFile(join(dir,'ZanState.log'),'active slot');
    await writeFile(join(dir,'Trace_0.log'),'trace');
    const showDialog=vi.fn().mockResolvedValueOnce({action:'Technical details'}).mockResolvedValueOnce({action:'Close'});
    await show({showDialog},root,String);
    const details=showDialog.mock.calls[1][2];
    expect(details.text.endsWith(dir)).toBe(true);
    expect(details.message).toContain('active slot');
    expect(details.message).toContain('legacy message');
    expect(details.message).not.toContain('LOGFILE.TXT');
  } finally {await rm(root,{recursive:true,force:true});}
},15000);

it('opens populated System/Logs and keeps the crash steps after command and journal rotation',async()=>{
  const root=await mkdtemp(join(tmpdir(),'zan-folder-'));
  const {show,traces,traceKey,runtime}=createRequire(join(import.meta.dirname,'../dist/index.js'))('./diagnostics');
  const previous=runtime.file;
  try{
    const dir=join(root,'System'),logs=join(dir,'Logs');
    await mkdir(logs,{recursive:true});
    await writeFile(join(logs,'LOGFILE.TXT'),'');
    await writeFile(join(dir,'Trace_0.log'),'zanthp.exe caused a EXCEPTION_ACCESS_VIOLATION in module zanthp.exe at 0023:00469759\r\n0023:00469759 (...) zanthp.exe\r\n0023:00465381 (...) zanthp.exe\r\n0023:004431EC (...) zanthp.exe');
    const [trace]=await traces(root,0);
    runtime.file=join(root,'runtime.jsonl');
    const steps=[{time:trace.date.getTime()-2000,line:9,command:'fight.23.0',script:'D848A308'},{time:trace.date.getTime()-50,trigger:'-1'}];
    await writeFile(runtime.file+'.1',JSON.stringify({event:'script-context',root,trace:traceKey(trace),steps,items:[]}));
    await writeFile(join(dir,'ZanCommands.log'),'later session');
    const open=vi.fn();
    await show({showDialog:async()=>({action:'Open logs folder'})},root,String,open);
    expect(open).toHaveBeenCalledWith(logs);
    const files=await readdir(logs);
    const report=await readFile(join(logs,files.find(f=>f.startsWith('Crash-'))!),'utf8');
    expect(report).toContain('fight.23.SingleOpponent');
    expect(report).toContain('No world trigger');
    expect(report).not.toContain('later session');
    expect(await readFile(join(logs,'Vortex-ZanCommands.log'),'utf8')).toContain('later session');
    expect(await readFile(join(logs,'LOGFILE.TXT'),'utf8')).toBe('');
    expect(await readFile(join(dir,'ZanCommands.log'),'utf8')).toBe('later session');
  }finally{runtime.file=previous;await rm(root,{recursive:true,force:true});}
});
it('keeps foreign files and uses the local journal folder if export is blocked',async()=>{
  const root=await mkdtemp(join(tmpdir(),'zan-export-'));
  const {exportLogs}=createRequire(join(import.meta.dirname,'../dist/index.js'))('./diagnostics');
  try{
    const dir=join(root,'System'),logs=join(dir,'Logs');
    await mkdir(logs,{recursive:true});
    await writeFile(join(logs,'Vortex-ZanState.log'),'owned by another tool');
    await writeFile(join(dir,'ZanState.log'),'slot=0 ok');
    const result=await exportLogs(root,String,journal(root));
    expect(result).toBe(join(root,'Vortex','ZanZarah','Logs'));
    expect(await readFile(join(result,'Vortex-ZanState.log'),'utf8')).toContain('slot=0 ok');
    expect(await readFile(join(logs,'Vortex-ZanState.log'),'utf8')).toBe('owned by another tool');
  }finally{await rm(root,{recursive:true,force:true});}
});
