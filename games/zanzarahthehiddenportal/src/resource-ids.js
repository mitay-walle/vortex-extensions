'use strict'
// A local identity belongs to its creator. Only resolved eight-digit UIDs
// cross the native compiler boundary. Never recycle disabled reservations.
const {createHash}=require('node:crypto')
const kinds=['','fairy','text','spell','item','npc','dialogue']
const native=/^[A-F0-9]{8}$/
const name=/^[a-z0-9][a-z0-9.-]{0,63}$/
function check(ok,msg){if(!ok)throw Error(msg)}
function parse(key,db){
 check(Number.isInteger(db)&&db>=1&&db<=6&&typeof key==='string','Invalid resource '+key)
 const [owner,kind,id,...rest]=key.split(':')
 check(!rest.length&&name.test(owner)&&kind===kinds[db]&&name.test(id||''),'Invalid resource '+key)
 return owner
}
function vanilla(key){
 const uid=key.split(':')[2].toUpperCase()
 check(native.test(uid),'Invalid resource '+key)
 return uid
}
const hash=key=>createHash('sha256').update(key).digest('hex').slice(0,7).toUpperCase()
function tableIds(bytes){
 const result=[]
 let p=4
 for(let n=bytes.readUInt32LE(0);n;n--){
  result.push(bytes.readUInt32LE(p).toString(16).padStart(8,'0').toUpperCase())
  const count=bytes.readUInt32LE(p+4)
  p+=8
  for(let i=0;i<count;i++)p+=12+bytes.readUInt32LE(p+8)
 }
 check(p===bytes.length,'Malformed base table')
 return result
}
function scoped(mod,db,uid){
 if(mod.identityVersion===1&&native.test(uid)&&mod.database?.add?.some(r=>r.db===db&&r.uid===uid))
  return mod.modId+':'+kinds[db]+':'+uid.toLowerCase()
 return uid
}
// Map typed references only. Never search and replace arbitrary translated text.
function transform(source,lookup){
 const mod=structuredClone(source)
 const resolve=(db,uid)=>lookup(db,scoped(source,db,uid))
 const script=s=>s.replace(/@([a-z0-9.-]+:(fairy|item|npc|spell|dialogue|text):[a-z0-9.-]+)(?=$|[\s,;)]|\.\d+$)/g,
  (_,key,kind)=>'@'+resolve(kinds.indexOf(kind),key))
  .replace(/^(tradingWizform\.\d+\.)([A-F0-9]{8})$/i,(_,prefix,id)=>prefix+resolve(1,id))
  .replace(/@([A-F0-9]{8})\b/g,(_,uid)=>{
   const row=source.database?.add?.find(r=>r.uid===uid)
   return '@'+(row?resolve(row.db,uid):uid)
  })
 function field(key,value){
  if(value&&typeof value==='object'&&typeof value.uid==='string')
   value.uid=resolve(2,value.uid)
  if(Array.isArray(value))return value.map(v=>typeof v==='string'?script(v):v)
  if(key==='text'&&typeof value==='string')return value.replace(/\{icon:ITM000:([^}]+):3\}/g,(_,uid)=>'{icon:ITM000:'+resolve(4,uid)+':3}')
  return value
 }
 for(const r of mod.database?.add||[]){
  r.uid=resolve(r.db,r.uid)
  for(const key of Object.keys(r.values||{}))r.values[key]=field(key,r.values[key])
 }
 for(const c of mod.database?.changes||[]){
  c.uid=resolve(c.db,c.uid)
  c.value=field(c.key,c.value)
  if(Object.hasOwn(c,'expected'))c.expected=field(c.key,c.expected)
 }
 for(const s of mod.database?.sequence||[])s.order=s.order.map(uid=>resolve(s.db,uid))
 for(const h of mod.handlers||[]){
  h.uid=resolve(h.event==='ItemUsed'?4:5,h.uid)
  if(h.quest?.defeat)h.quest.defeat.uid=resolve(5,h.quest.defeat.uid)
 }
 for(const s of mod.scripts||[]){
  s.id=s.id.replace(/^([45])-(.+)-([1-5])$/,(_,db,id,col)=>db+'-'+resolve(+db,id)+'-'+col)
  s.source=script(s.source)
 }
 for(const i of mod.icons||[])if(i.db&&i.uid)i.uid=resolve(i.db,i.uid)
 const text=mod.renderedText
 for(const part of [text,...Object.values(text?.locales||{})]){
  if(!part)continue
  if(mod.identityVersion===1&&part.strings){
   part.strings=Object.fromEntries(Object.entries(part.strings).map(([k,v])=>[k.includes(':')?k:mod.modId+':label:'+k,v]))
  }
  for(const layout of [...Object.values(part.layouts||{}),...Object.values(part.fallbackLayouts||{})]){
   for(const i of layout.icons||[])i.uid=resolve(i.db,i.uid)
   if(mod.identityVersion===1)for(const l of layout.labels||[])if(!l.key.includes(':'))l.key=mod.modId+':label:'+l.key
  }
 }
 delete mod.identityVersion
 return mod
}
function preview(mod){
 check(mod.identityVersion===1&&name.test(mod.modId||'')&&mod.modId!=='vanilla','Invalid resource owner')
 for(const row of mod.database?.add||[])if(!native.test(row.uid))check(parse(row.uid,row.db)===mod.modId,'Foreign creation '+row.uid)
 return transform(mod,(db,id)=>{
  if(native.test(id))return id
  if(parse(id,db)==='vanilla')return vanilla(id)
  return hash(id)+(db-1)
 })
}
function plan(mods,readBase,prior={version:1,ids:{}}){
 check(prior.version===1&&prior.ids&&typeof prior.ids==='object','Invalid UID registry')
 const collisions=[]
 const ids={...prior.ids},active=new Map(),used=new Map(),base=new Map()
 const baseFor=db=>{
  if(!base.has(db))base.set(db,new Set(tableIds(readBase('Data/_fb0x0'+db+'.fbs'))))
  return base.get(db)
 }
 let fixed=0
 const reserve=(db,uid,key)=>{
  check(native.test(uid)&&!baseFor(db).has(uid)&&!used.has(db+':'+uid),'UID collision '+key+' '+uid)
  used.set(db+':'+uid,key)
 }
 for(const [key,uid] of Object.entries(ids)){
  const db=kinds.indexOf(key.split(':')[1])
  check(parse(key,db)!=='vanilla','Invalid UID registry')
  reserve(db,uid,key)
 }
 for(const m of mods){
  check(m.modId!=='vanilla'||(!m.database?.add?.length&&m.identityVersion===undefined),'Invalid resource owner')
  if(m.identityVersion!==undefined)check(m.identityVersion===1&&name.test(m.modId||''),'Invalid resource owner')
  for(const row of m.database?.add||[]){
   const key=scoped(m,row.db,row.uid)
   if(native.test(key)){
    // Published native IDs are already embedded in saves, scenes and scripts.
    // Give them qualified names while keeping their exact native values.
    check(name.test(m.modId||'')&&Number.isInteger(row.db)&&row.db>=1&&row.db<=6,'Invalid resource owner')
    const db=row.db,slot=db+':'+key,owner=m.modId+':'+kinds[db]+':'+key.toLowerCase()
    if(baseFor(db).has(key)&&m.database.sequence?.some(s=>s.db===db&&s.remove?.includes(key)))continue
    check(!active.has(owner),'Duplicate or foreign creation '+owner)
    if(used.has(slot)&&used.get(slot)!==owner)throw Error('Reserved UID '+slot+' '+m.modId+' '+used.get(slot))
    if(Object.hasOwn(ids,owner))check(ids[owner]===key,'UID collision '+owner+' '+key)
    else {reserve(db,key,owner);ids[owner]=key}
    active.set(owner,db)
    fixed++
    continue
   }
   check(m.identityVersion===1&&parse(key,row.db)===m.modId&&!active.has(key),'Duplicate or foreign creation '+key)
   active.set(key,row.db)
  }
 }
 for(const key of [...active.keys()].sort()){
  if(Object.hasOwn(ids,key))continue
  const db=active.get(key)
  if(!base.has(db))base.set(db,new Set(tableIds(readBase('Data/_fb0x0'+db+'.fbs'))))
  let uid,n=0
  do{uid=hash(key+'#'+n++)+(db-1)}while(used.has(db+':'+uid)||base.get(db).has(uid))
  if(n>1)collisions.push({key,uid,skipped:n-1})
  reserve(db,uid,key);ids[key]=uid
 }
 const resolved=mods.map(m=>m.identityVersion!==1?m:transform(m,(db,key)=>{
  if(native.test(key))return key
  if(parse(key,db)==='vanilla'){
   const uid=vanilla(key)
   check(baseFor(db).has(uid),'Missing resource '+key)
   return uid
  }
  check(active.get(key)===db,'Missing resource '+key)
  return ids[key]
 }))
 return {mods:resolved,diagnostics:{active:active.size,fixed,assigned:Object.keys(ids).length-Object.keys(prior.ids).length,collisions},registry:{version:1,ids}}
}
module.exports={plan,preview}
