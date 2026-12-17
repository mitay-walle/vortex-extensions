'use strict';
const fs = require('node:fs/promises');
const path = require('node:path');
const run = require('node:util').promisify(require('node:child_process').execFile);
const names = ['LOGFILE.TXT','USERLOG.TXT','NETLOG.TXT','LOGDATA.csv'];
const game = /^(zanthp|zanzarah)\.exe$/i;
const folder = root => path.join(root,'System');
const sources = ['ZanState.log','ZanUI.log','ZZVideo.log','ReShade.log',...names.map(n=>path.join('Logs',n))];

// Vortex owns this journal. It never writes to the game or requires a mod.
function journal(base) {
  const file = base && path.join(base,'Vortex','ZanZarah','runtime.jsonl');
  let chain = Promise.resolve();
  let warned = false;
  function record(event, data = {}) {
    if (!file) return Promise.resolve();
    const line = JSON.stringify({time:new Date().toISOString(),event,...data})+'\n';
    chain = chain.then(async () => {
      await fs.mkdir(path.dirname(file),{recursive:true});
      const stat = await fs.lstat(file).catch(e => { if (e.code !== 'ENOENT') throw e; });
      if (stat && !stat.isFile()) throw Error('Invalid log file');
      if (stat && stat.size + Buffer.byteLength(line) > 2*1024*1024)
        await fs.rename(file,file+'.1');
      await fs.appendFile(file,line);
    }).catch(err => {
      if (!warned) console.warn('ZanZarah diagnostics',err.code || err.message);
      warned = true;
    });
    return chain;
  }
  function launch(root, exe, pid, onBlocked) {
    const started = Date.now();
    const offsets = new Map();
    let busy = false, closed = false;
    record('start',{exe,pid,root});
    async function scan(initial) {
      for (const name of sources) {
        const source = path.join(root,'System',name);
        try {
          const s = await fs.lstat(source);
          if (!s.isFile()) continue;
          const prev = offsets.get(name);
          if (prev && s.ino===prev.ino && s.size===prev.size && s.mtimeMs===prev.mtimeMs) continue;
          if (initial && s.mtimeMs < started) {
            offsets.set(name,s);
            record('baseline',{name,size:s.size});
            continue;
          }
          const offset = prev && s.ino===prev.ino && s.size>prev.size ? prev.size : 0;
          const start = Math.max(offset,s.size-16384);
          const f = await fs.open(source,'r');
          try {
            const {buffer,bytesRead} = await f.read(Buffer.alloc(s.size-start),0,s.size-start,start);
            const bytes = buffer.subarray(0,bytesRead);
            let text = bytes.toString();
            if (text.includes('\ufffd')) text = new TextDecoder('windows-1251').decode(bytes);
            record('output',{name,offset:start,skipped:start-offset,text});
            if(name==='ZanState.log'&&onBlocked){
              for(const m of text.matchAll(/event=6 slot=(\d+) load blocked: (?:fairy ([A-F0-9]{8}) saved=(\d+) current=(-?\d+)|unreadable save or fairy table)/g)){
                onBlocked({slot:Number(m[1])+1,uid:m[2],saved:m[3],current:m[4]});
              }
            }
            offsets.set(name,{ino:s.ino,size:start+bytesRead,mtimeMs:s.mtimeMs});
          } finally { await f.close(); }
        } catch (e) {
          if (e.code !== 'ENOENT') record('read-error',{name,code:e.code});
          offsets.delete(name);
        }
      }
    }
    let pending = scan(true);
    const timer = setInterval(()=>{
      if (busy) return;
      busy = true;
      pending = pending.then(()=>scan(false)).finally(()=>{busy=false;});
    },2000);
    timer.unref?.();
    return async function finish(reason) {
      if (closed) return;
      closed = true;
      clearInterval(timer);
      const durationMs = Date.now()-started;
      await pending;
      await scan(false);
      await record(reason,{exe,pid,durationMs});
    };
  }
  return {file,record,launch};
}
const runtime = journal(process.env.LOCALAPPDATA);

async function tail(file,limit=4096) {
  try {
    const stat = await fs.lstat(file);
    if (!stat.isFile() || !stat.size) return '';
    const f = await fs.open(file,'r');
    try {
      const buf = Buffer.alloc(Math.min(stat.size,limit));
      const { bytesRead } = await f.read(buf,0,buf.length,stat.size-buf.length);
      const data = buf.subarray(0,bytesRead);
      const text = data.toString('utf8');
      return (text.includes('\ufffd') ? new TextDecoder('windows-1251').decode(data) : text).replace(/\0/g,'').trim();
    } finally { await f.close(); }
  } catch (e) { if (e.code !== 'ENOENT') throw e; }
}

// Query only Application faults, hangs and Windows Error Reporting summaries.
// Use named event fields so the Windows UI language does not affect matching.
async function events(since, root) {
  const script = String.raw`
[Console]::OutputEncoding = [Text.Encoding]::UTF8
$start = [DateTimeOffset]::FromUnixTimeMilliseconds([long]$env:ZAN_START).UtcDateTime.ToString('yyyy-MM-ddTHH:mm:ss.fffZ')
$filter = "*[System[(EventID=1000 or EventID=1001 or EventID=1002) and TimeCreated[@SystemTime >= '$start']]]"
try {
  Get-WinEvent -LogName Application -FilterXPath $filter -ErrorAction Stop |
    Where-Object { $_.ProviderName -in 'Application Error','Application Hang','Windows Error Reporting' } |
    ForEach-Object {
      if ($_.ToXml() -notmatch '>(zanthp|zanzarah)\.exe<') { return }
      $d = @{}
      foreach ($field in ([xml]$_.ToXml()).Event.EventData.Data) { if ($field.Name) { $d[$field.Name]=$field.InnerText } }
      if ($_.Id -eq 1001 -and $d.EventName -notmatch '^(APPCRASH|AppHang|BEX)') { return }
      $app = if ($_.Id -eq 1001) { $d.P1 } else { $d.AppName }
      if ($app -match '^(zanthp|zanzarah)\.exe$') {
        [pscustomobject]@{app=$app;file=$d.AppPath;id=$_.Id;time=$_.TimeCreated.ToString('s');module=$d.ModuleName;code=$d.ExceptionCode}
      }
    } | Select-Object -First 20 | ConvertTo-Json -Compress
} catch { if ($_.FullyQualifiedErrorId -notlike 'NoMatchingEventsFound*') { throw } }
`;
  const exe = path.join(process.env.SystemRoot,'System32','WindowsPowerShell','v1.0','powershell.exe');
  const { stdout } = await run(exe,['-NoProfile','-NonInteractive','-Command',script],
    { windowsHide:true, timeout:15000, env:{...process.env,ZAN_START:String(since)} });
  return [].concat(JSON.parse(stdout.trim() || '[]')).filter(e => game.test(e.app) &&
    (!e.file || path.resolve(e.file).toLowerCase() === path.resolve(root,'System',e.app).toLowerCase()));
}

async function traces(root, since) {
  const dir = path.join(root,'System');
  const files = await fs.readdir(dir).catch(() => []);
  const results = [];
  for (const name of files.filter(n => /^Trace_\d+\.log$/i.test(n))) {
    const file = path.join(dir,name);
    try {
      const stat = await fs.lstat(file);
      if (!stat.isFile() || stat.mtimeMs < since) continue;
      const text = await tail(file);
      if (/zanthp\.exe caused .*EXCEPTION/i.test(text || ''))
        results.push({name, date:stat.mtime, text});
    } catch { /* The game can rotate a trace during a scan. */ }
  }
  return results.sort((a,b) => b.date-a.date).slice(0,3);
}

function traceHint(trace,t) {
  const text=trace?.text || '';
  if(/EIP=511A7500\b/i.test(text) && /00000300\s+0x0047471A\b/i.test(text) && /\b0x00470DCF\b/i.test(text))
    return t('Overhaul 1.4 damaged the exploration menu Back handler. Update to Overhaul 1.4.1 and extension 0.0.19 or later, then deploy.');
  return '';
}

// Optional local observer. Never associate a trace by filename or PID alone.
function timeline(trace,rows,t) {
  const fault=trace.text.match(/^zanthp\.exe caused [^\r\n]+/im)?.[0];
  if (!fault) return [];
  const match=rows.findLastIndex(e=>e.event==='game.debug' && e.text===fault &&
    Number.isInteger(e.pid) && Math.abs(Date.parse(e.time)-trace.date.getTime())<2000);
  if (match<0) return [];
  const hit=rows[match], lines=[];
  for(let i=match-1;i>=0 && lines.length<6;i--) {
    const e=rows[i];
    if(e.event==='observer.start') break;
    if(e.pid!==hit.pid) continue;
    if(e.event==='launch.process'||e.event==='launch.exit') break;
    const ms=Date.parse(hit.time)-Date.parse(e.time);
    if(!(ms>=0 && ms<=60000)) continue;
    let detail;
    if(e.event==='player.scene' && /^sc_\d{4}$/i.test(e.value)) detail=e.value;
    if(e.event==='player.menu' && Number.isInteger(e.previous) && Number.isInteger(e.value))
      detail=t('Menu')+' '+e.previous+' → '+e.value;
    if(e.event==='load.message' && /game state loaded/i.test(e.text)) detail=t('Game state loaded');
    if(e.event==='battle.sequence' && e.value===true) detail=t('Battle started');
    if(detail) lines.unshift('−'+ms+' ms · '+detail);
  }
  return lines.length?[t('Before the crash')+' · PID '+hit.pid,...lines]:[];
}

// The engine trace is a native stack, not a script backtrace. Keep the
// source that launched a duel separate from the instruction that faulted.
function duelFault(text) {
  // The lookup can fault in the getter or return null to the following read.
  const address=/^zanthp\.exe caused a EXCEPTION_ACCESS_VIOLATION in module zanthp\.exe at 0023:(0040717C|00469759)\s*$/im.exec(text)?.[1];
  const stack=/^0023:([0-9a-f]{8}) .*zanthp\.exe\r?\n0023:00465381 .*zanthp\.exe\r?\n0023:004431EC .*zanthp\.exe/im.exec(text);
  return Boolean(address&&stack&&address.toUpperCase()===stack[1].toUpperCase());
}

function fields(data, wanted) {
  let p=0;
  const word=()=>{const v=data.readUInt32LE(p);p+=4;return v;};
  const rows=new Map();
  for(let n=word();n;n--){
    const uid=word(), selected=wanted.has(uid), row=new Map();
    for(let k=word();k;k--){
      const type=word(), col=word(), size=word();
      if(size>data.length-p)throw Error('Invalid game table');
      if(selected){
        if(type===0)row.set(col,data.subarray(p,p+size));
        if(type===3&&size>=4)row.set(col,data.readUInt32LE(p));
      }
      p+=size;
    }
    if(selected)rows.set(uid,row);
  }
  if(p!==data.length)throw Error('Invalid game table');
  return rows;
}

async function duelSources(root,staging,enabled) {
  const candidates=[];
  for(const mod of enabled){
    if(mod.type!=='root'||!mod.installationPath)continue;
    const dir=path.resolve(staging,mod.installationPath);
    if(path.dirname(dir)!==path.resolve(staging))continue;
    const folder=path.join(dir,'Configs','ZanMerge');
    const files=await fs.readdir(folder).catch(()=>[]);
    for(const file of files){
      if(!/^[a-z0-9][a-z0-9.-]{0,63}\.json$/i.test(file))continue;
      try{
        const source=path.join(folder,file), stat=await fs.lstat(source);
        if(!stat.isFile()||stat.size>16777216)continue;
        const patch=JSON.parse((await fs.readFile(source,'utf8')).replace(/^\uFEFF/,''));
        if(!/^[a-z0-9][a-z0-9.-]{0,63}$/.test(patch.modId))continue;
        const version=/^\d{1,7}\.\d{1,7}\.\d{1,7}$/.test(patch.release)?patch.release:'';
        const add=(uid,lines)=>{
          if(!/^[A-F0-9]{8}$/.test(uid)||!Array.isArray(lines))return;
          for(const line of lines){
            const m=/^(?:fight|\*)\.(-1|\d{1,4})\.(-1|0|1|SingleOpponent|MultipleOpponents)$/.exec(line);
            if(m&&candidates.length<128)candidates.push({mod:patch.modId,version,file,uid,arena:m[1],mode:({SingleOpponent:'0',MultipleOpponents:'1'})[m[2]]??m[2]});
          }
        };
        for(const c of patch.database?.changes||[])if(c.db===5&&c.key==='trigger')add(c.uid,c.value);
        for(const s of patch.scripts||[])if(/^5-[A-F0-9]{8}-1$/.test(s.id))add(s.id.split('-')[1],s.source.split(/\r?\n/));
        for(const h of patch.handlers||[])if(h.event==='NpcInteraction')add(h.uid,h.commands);
      }catch{ /* A broken mod must not suppress a crash alert. */ }
    }
  }
  if(!candidates.length)return [];
  async function table(n,ids){
    const file=path.join(root,'Data','_fb0x0'+n+'.fbs');
    const stat=await fs.stat(file);
    if(!stat.isFile()||stat.size>33554432)return new Map();
    return fields(await fs.readFile(file),new Set(ids));
  }
  const npcs=await table(5,candidates.map(c=>parseInt(c.uid,16)));
  const names=await table(2,[...npcs.values()].map(r=>r.get(3))).catch(()=>new Map());
  const result=[];
  for(const c of candidates){
    const row=npcs.get(parseInt(c.uid,16));
    const lines=row?.get(24)?.toString('latin1').replace(/\0+$/,'').split(/\r?\n/);
    const name=names.get(row?.get(3))?.get(0);
    const label=name?new TextDecoder('windows-1251').decode(name):row?.get(19)?.toString('latin1')||'';
    lines?.forEach((line,i)=>{
      if(line==='*.'+c.arena+'.'+c.mode&&result.length<32)
        result.push({...c,npc:label.replace(/[\x00-\x1f]/g,'').slice(0,64),line:i+1});
    });
  }
  return result;
}

function readableCommand(command){
  return command.replace(/^fight\.(-?\d+)\.([01])$/,(_,arena,mode)=>
    'fight.'+arena+'.'+(mode==='0'?'SingleOpponent':'MultipleOpponents'));
}
function scriptSummary(trace,items,t) {
  const match=duelFault(trace.text);
  const fault=/^zanthp\.exe caused (?:a |an )?(\w+)(?: in module ([\w.-]+))?(?: at \w+:([a-f0-9]+))?/im.exec(trace.text);
  const lines=[];
  if(match){
    lines.push(t('Duel retreat failed'),t('The game could not read the world trigger used by the retreat camera.'));
  }else{
    lines.push(traceHint(trace,t)||(fault?.[1]==='EXCEPTION_ACCESS_VIOLATION'?
      t('The game tried to access invalid memory.'):t('The game stopped unexpectedly.')));
  }
  if(fault?.[2])lines.push([fault[2],fault[3]?'0x'+fault[3]:''].filter(Boolean).join(' · '));
  if(!match||!Array.isArray(items)||!items.length){
    lines.push(t('The trace does not identify a script. Check Technical details for the original stack.'));
    return lines;
  }
  lines.push('',t('Matching duel commands in the deployed NPC table'));
  for(const row of items.slice(0,6)){
    if(!row||!Number.isInteger(row.line))continue;
    const scene=/^\d{1,4}$/.test(row.arena)?'sd_'+row.arena.padStart(4,'0')+'.scn':t('Random arena');
    lines.push([row.mod,row.version,row.npc,row.uid].filter(Boolean).join(' · '),
      row.file+' · Trigger · '+t('Line')+' '+row.line+' · '+readableCommand('fight.'+row.arena+'.'+row.mode),
      'Data/_fb0x05.fbs · 5-'+row.uid+'-1 · '+scene);
  }
  if(items.length>6)lines.push(t('Additional matches')+' · '+(items.length-6));
  lines.push(t('Line numbers refer to the deployed script. The stack does not prove which command ran.'));
  lines.push(t('NPC retreat can crash without a world trigger. Check the fight line in Studio and choose an arena without an escape zone.'));
  return lines;
}
// Keep the full dispatch history on disk. A crash report holds only the tail
// from that launch. Never substitute a later session for a rotated trace.
async function commands(root,since,until){
  const file=path.join(root,'System','ZanCommands.log');
  const data=await tail(file,65536).catch(()=>'');
  const rows=[];
  for(const line of (data||'').split(/\r?\n/)){
    const m=/^(\S+) (\d+) (?:([0-9A-F]{8}) (\d+) ([\x21-\x7e]{1,512})|retreat trigger=(-?\d+))$/.exec(line);
    if(!m)continue;
    const time=Date.parse(m[1]);
    if(!(time>=since&&time<=until))continue;
    rows.push({time,pid:m[2],script:m[3],line:m[4],command:m[5],trigger:m[6]});
  }
  return rows.filter(r=>r.pid===rows.at(-1)?.pid).slice(-5);
}
function commandLines(rows,t){
  if(!Array.isArray(rows)||!rows.length)return [];
  return [t('Last script steps'),...rows.slice(-5).map(r=>{
    const time=new Date(r.time).toLocaleTimeString()+'.'+String(r.time%1000).padStart(3,'0');
    return time+' · '+(r.command?readableCommand(r.command)+' · '+t('Line')+' '+r.line+' · '+r.script:
      t('Retreat camera')+' · '+(r.trigger==='-1'?t('No world trigger'):'Trigger '+r.trigger));
  })];
}
function traceKey(trace) {
  return trace.date.getTime()+'-'+require('node:crypto').createHash('sha256').update(trace.text).digest('hex');
}
async function contexts(file,root,history) {
  const found=new Map();
  if(!file)return found;
  for(const journal of [file+'.1',file])for(const line of (await tail(journal,2*1024*1024).catch(()=>'')||'').split('\n')){
    try{
      const data=JSON.parse(line);
      if(data.event==='script-context'&&path.resolve(data.root).toLowerCase()===path.resolve(root).toLowerCase()){found.set(data.trace,data.items);history?.set(data.trace,data.steps);}
    }catch{ /* Journal rotation may split a line. */ }
  }
  return found;
}

// The engine's four legacy files can remain empty. Keep the original live
// files in System and export separate, identifiable snapshots to Logs.
const reportHeader='ZanZarah · Vortex\r\n';
async function writeReport(dir,name,text){
  const dest=path.join(dir,name);
  const old=await fs.lstat(dest).catch(e=>{if(e.code!=='ENOENT')throw e;});
  if(old){
    if(!old.isFile())throw Error('Invalid log file');
    const f=await fs.open(dest,'r');
    try{
      const head=Buffer.alloc(Buffer.byteLength(reportHeader));
      await f.read(head,0,head.length,0);
      if(head.toString()!==reportHeader)throw Error('Invalid log file');
    }finally{await f.close();}
    if(name.startsWith('Crash-')&&old.size>=Buffer.byteLength(reportHeader+text+'\r\n'))return;
  }
  const temp=dest+'.'+require('node:crypto').randomUUID()+'.tmp';
  try{
    await fs.writeFile(temp,reportHeader+text+'\r\n',{flag:'wx'});
    await fs.rename(temp,dest);
  }finally{await fs.unlink(temp).catch(()=>{});}
}
async function exportLogs(root,t,logger=runtime){
  const system=folder(root);
  const recent=await traces(root,0);
  const history=new Map();
  const scripts=recent.length?await contexts(logger?.file,root,history):new Map();
  const reports=[];
  for(const trace of recent){
    const key=traceKey(trace);
    const stamp=trace.date.toISOString().replace(/[:.]/g,'-');
    const lines=[trace.name+' · '+trace.date.toLocaleString(),'',
      ...scriptSummary(trace,scripts.get(key),t),'',...commandLines(history.get(key),t),
      '',t('Technical details'),trace.text];
    reports.push(['Crash-'+stamp+'-'+key.slice(-8)+'.txt',lines.join('\r\n')]);
  }
  for(const name of ['ZanCommands.log',...sources]){
    const source=path.join(system,name);
    const value=await tail(source,name==='ZanCommands.log'?8*1024*1024:1024*1024).catch(()=>null);
    if(!value)continue;
    const modified=await fs.stat(source).catch(()=>null);
    if(!modified)continue;
    reports.push(['Vortex-'+path.basename(name),name+' · '+modified.mtime.toLocaleString()+'\r\n\r\n'+value]);
  }
  const primary=path.join(system,'Logs');
  const fallback=logger?.file&&path.join(path.dirname(logger.file),'Logs');
  for(const dir of [primary,fallback].filter(Boolean)){
    try{
      await fs.mkdir(dir,{recursive:true});
      if(!(await fs.lstat(dir)).isDirectory())throw Error('Invalid log folder');
      for(const [name,text] of reports)await writeReport(dir,name,text);
      return dir;
    }catch(error){
      await logger?.record?.('export-error',{dir,code:error.code||error.message});
      if(dir===fallback||!fallback)throw error;
    }
  }
}

async function show(api,root,t,openPath=file=>require('vortex-api').util.opn(file)) {
  let technical=false;
  for (;;) {
    const lines=[],raw=[];
    const recent=await traces(root,Date.now()-7*86400000);
    const rows=[];
    if(recent.length && process.env.LOCALAPPDATA) {
      const file=path.join(process.env.LOCALAPPDATA,'ZanTrace','events.jsonl');
      const data=await tail(file,2*1024*1024).catch(()=>null);
      for(const line of (data||'').split('\n')) {
        try { const row=JSON.parse(line); if(row?.event) rows.push(row); }
        catch { /* Partial first or last record. */ }
      }
    }
    const history=new Map();
    const scripts=recent.length?await contexts(runtime.file,root,history):new Map();
    const current=await commands(root,Date.now()-7*86400000,Date.now());
    if(!recent.length)lines.push(...commandLines(current,t),'');
    for(const trace of recent){
      const title=trace.date.toLocaleString()+' · '+trace.name;
      lines.push(title,...scriptSummary(trace,scripts.get(traceKey(trace)),t),...commandLines(history.get(traceKey(trace)),t),...timeline(trace,rows,t),'');
      raw.push(title,trace.text,'');
    }
    const dir=folder(root);
    if(technical||!recent.length){
      const target=technical?raw:lines;
      target.push(t('Windows crashes and hangs in the last seven days'));
      try{
        const records=await events(Date.now()-7*86400000,root);
        if(!records.length)target.push(t('No matching Windows events.'));
        for(const e of records)target.push([e.time,e.app,'#'+e.id,e.module,e.code].filter(Boolean).join(' · '));
      }catch{target.push(t('Windows event log unavailable.'));}
    }
    if(technical)for(const name of ['ZanCommands.log',...sources]){
      try{
        const value=await tail(path.join(dir,name));
        if(value)raw.push('',name,value);
      }catch(e){raw.push('',name,e.message);}
    }
    const toggle=technical?t('Crash summary'):t('Technical details');
    const {action}=await api.showDialog('info',t('Game logs'),{
      text:technical?t('Latest 4 KB per file')+' · '+dir:t('Crash summary'),
      message:(technical?raw:lines).join('\n'),
    },[{label:toggle},...(current.length?[{label:t('Open command log')}]:[]),{label:t('Open logs folder')},{label:t('Refresh')},{label:t('Close')}]);
    if(action===t('Open command log')){await openPath(path.join(root,'System','ZanCommands.log'));continue;}
    if(action===toggle){technical=!technical;continue;}
    if(action===t('Open logs folder'))await openPath(await exportLogs(root,t));
    if(action!==t('Refresh'))break;
  }
}
// Use Vortex's renderer bridge to the native OS dialog. Only show the
// exception summary here. Register dumps and full paths stay in Game logs.
async function crashDialog(t,message,trace,event) {
  const dialog = globalThis.window?.api?.dialog;
  if (!dialog?.showMessageBox) return false;
  const detail = trace
    ? trace.summary||[trace.name, traceHint(trace,t), trace.text?.match(/^zanthp\.exe caused [^\r\n]{1,240}/im)?.[0]]
    : [event.app, event.time, '#' + event.id, event.module, event.code];
  const result = await dialog.showMessageBox({
    type:'error', title:t('ZanZarah: The Hidden Portal'), message,
    detail:detail.filter(Boolean).join(trace?.summary?'\n':' · ').slice(0,1500),
    buttons:[t('Game logs'),t('Close')], defaultId:1, cancelId:1, noLink:true,
  });
  return result?.response === 0;
}

function watch(api,active,root,t,open,read=events,readTraces=traces,logger,snapshot,onBlocked) {
  let duelList;
  let finish;
  let session = 0;
  let start;
  const running = tools => Object.keys(tools || {}).some(k => game.test(path.basename(k)));
  api.onStateChange?.(['session','base','toolsRunning'],(before,after) => {
    if (!active()) { finish?.('inactive'); finish = start = undefined; return; }
    if (running(after)) {
      if (!running(before)) {
        session++;
        start = Date.now();
        const key = Object.keys(after).find(k=>game.test(path.basename(k)));
        const dir = root();
        duelList=dir&&snapshot?Promise.resolve().then(()=>snapshot(dir)).catch(()=>[]):Promise.resolve([]);
        if (dir && logger) finish = logger.launch(dir,path.basename(key),after[key]?.pid,onBlocked);
      }
      return;
    }
    if (!running(before)) return;
    finish?.('exit');
    finish = undefined;
    const exited = session, launched=duelList;
    const since = start ?? Date.now()-15000;
    start = undefined;
    const dir = root();
    if (!dir) return;
    const relevant = () => session === exited && active() && root() === dir;
    setTimeout(async () => {
      if (!relevant()) return;
      try {
        const native = await readTraces(dir,since);
        const hits = native.length ? native : await read(since,dir);
        logger?.record('crash-check',{since,traces:native.map(v=>v.name),events:native.length ? [] :
          hits.map(({app,id,module,code})=>({app,id,module,code}))});
        if(!relevant())return;
        for(const trace of native){
          if(!(trace.date instanceof Date))continue;
          const items=duelFault(trace.text)?await launched||[]:[];
          const steps=await commands(dir,since,trace.date.getTime());
          trace.summary=[...scriptSummary(trace,items,t),...commandLines(steps,t)];
          await logger?.record('script-context',{root:dir,trace:traceKey(trace),items,steps});
        }
        // Save the matching launch context first. Export failures must not
        // suppress a native crash notification.
        if(logger?.file)await exportLogs(dir,t,logger).catch(()=>{});
        if(!hits.length||!relevant())return;
        const message = native.length ? t('ZanZarah recorded a crash.') : t('Windows recorded a ZanZarah crash or hang.');
        api.sendNotification({ type:'warning', id:'zanzarah-crash',
          message,
          actions:[{title:t('Game logs'),action:open}] });
        // Older hosts can lack this bridge. Keep the Vortex warning in all cases.
        const inspect = await crashDialog(t,message,native[0],hits[0]).catch(() => false);
        if (inspect && relevant()) await open();
      } catch { logger?.record('crash-check-unavailable',{since}); api.sendNotification({type:'info',id:'zanzarah-log-unavailable',message:t('Windows event log unavailable.')}); }
    },6000);
  });
}
module.exports = { exportLogs, commands, commandLines, duelSources, scriptSummary, traceKey, contexts, timeline, traceHint, journal, runtime, watch, show, tail, events, traces };
