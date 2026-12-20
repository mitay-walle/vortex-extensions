'use strict'
const {test}=require('node:test')
const assert=require('node:assert/strict')
const {plan}=require('./resource-ids')
const {describe}=require('./merge')
const base=()=>Buffer.alloc(4)
const mod=modId=>({version:1,identityVersion:1,modId,database:{lang:'en',add:[
 {db:2,uid:'ABCDE001',template:'11126631',values:{text:'Name'}},
 {db:1,uid:'ABCDE000',template:'11126630',values:{name:{uid:'ABCDE001'}}},
 {db:5,uid:'ABCDE004',template:'11126634',values:{init:['defaultWizForm.@ABCDE000.2'],trigger:['tradingWizform.1.ABCDE000']}}
]},icons:[{db:1,uid:'ABCDE000',file:'icons/pic.png'}]})
test('same local IDs in independent projects, reorder, disable and restore',()=>{
 const a=mod('a'),b=mod('b')
 const {mods,registry}=plan([a,b],base)
 assert.deepEqual(plan([b,a],base).registry,registry)
 const off=plan([b],base,registry)
 assert.deepEqual(plan([a,b],base,off.registry).mods,mods)
 assert.equal(new Set(Object.values(registry.ids)).size,6)
 for(const m of mods){
  const [name,fairy,npc]=m.database.add
  assert.equal(fairy.values.name.uid,name.uid)
  assert.equal(m.icons[0].uid,fairy.uid)
  assert.equal(npc.values.init[0],'defaultWizForm.@'+fairy.uid+'.2')
  assert.equal(npc.values.trigger[0],'tradingWizform.1.'+fairy.uid)
 }
 assert.equal(a.icons[0].uid,'ABCDE000')
 assert.equal([...describe(a).markers].filter(k=>describe(b).markers.has(k)).length,0)
})
test('references require an active creator and correct type',()=>{
 const a=mod('a'),b={version:1,identityVersion:1,modId:'b',database:{changes:[{db:2,uid:'a:text:abcde001',key:'text',value:'New',expected:'Name'}]}}
 const {mods,registry}=plan([a,b],base)
 assert.equal(mods[1].database.changes[0].uid,mods[0].database.add[0].uid)
 assert.throws(()=>plan([b],base,registry),/Missing resource/)
 b.database.changes[0].db=4
 assert.throws(()=>plan([a,b],base),/Invalid resource/)
 assert.throws(()=>plan([a,a],base),/Duplicate/)
})
test('collision with legacy row, saved reservation and source font labels',()=>{
 const a=mod('a')
 const first=plan([a],base)
 const legacy={modId:'old',database:{add:[{db:2,uid:first.mods[0].database.add[0].uid}]}}
 const reassigned=plan([legacy,a],base)
 assert.notEqual(reassigned.mods[1].database.add[0].uid,legacy.database.add[0].uid)
 assert.equal(reassigned.diagnostics.collisions[0].key,'a:text:abcde001')
 assert.equal(plan([a],base,first.registry).diagnostics.assigned,0)
 assert.throws(()=>plan([legacy],base,first.registry),/Reserved/)
 const art={version:1,identityVersion:1,modId:'art',renderedText:{strings:{name:'Name'},layouts:{PAGE:{labels:[{key:'name'}],icons:[{db:1,uid:'a:fairy:abcde000'}]}}}}
 const p=plan([art,a],base).mods[0].renderedText
 assert.equal(p.layouts.PAGE.icons[0].uid,first.mods[0].icons[0].uid)
 assert.equal(p.strings[p.layouts.PAGE.labels[0].key],'Name')
})

test('UID diagnostics preserve identifiers and translate recovery steps',()=>{
 const {uidIssue}=require('./merge')
 const ru=require('./locales/ru.json')
 assert.match(uidIssue('Reserved UID 2:12345671 legacy a:text:name',k=>ru[k]),/занятый UID.*legacy a:text:name/)
 assert.match(uidIssue('Missing resource a:text:name',k=>ru[k]),/Включите.*a:text:name/)
 assert.equal(uidIssue('Sequence base changed',k=>ru[k]),null)
})

test('published rows keep native save values and expose typed keys to other mods',()=>{
 const old={modId:'old',database:{add:[{db:1,uid:'ABCDE000'}]}}
 const use={modId:'addon',identityVersion:1,icons:[{db:1,uid:'old:fairy:abcde000'}]}
 const a=plan([use,old],base)
 assert.equal(a.registry.ids['old:fairy:abcde000'],'ABCDE000')
 assert.equal(a.mods[0].icons[0].uid,'ABCDE000')
 assert.equal(a.diagnostics.fixed,1)
 const off=plan([mod('other')],base,a.registry)
 assert.throws(()=>plan([use],base,off.registry),/Missing resource/)
 assert.throws(()=>plan([{...old,modId:'other'}],base,off.registry),/Reserved UID/)
 assert.throws(()=>plan([old,{...old,modId:'other'}],base),/Reserved UID/)
 const back=plan([old,use],base,off.registry)
 assert.deepEqual(back.mods,a.mods.slice().reverse())
 assert.equal(back.diagnostics.assigned,0)
})
test('rebuilding an existing row layout does not claim a native base UID',()=>{
 const bytes=Buffer.alloc(12)
 bytes.writeUInt32LE(1)
 bytes.writeUInt32LE(0xABCDE003,4)
 const db={add:[{db:4,uid:'ABCDE003'}],sequence:[{db:4,remove:['ABCDE003']}]}
 const a=plan([{modId:'old',database:db}],()=>bytes)
 assert.deepEqual(a.registry.ids,{})
 assert.equal(a.diagnostics.fixed,0)
 assert.throws(()=>plan([{modId:'new',database:{add:db.add}}],()=>bytes),/UID collision/)
})

test('vanilla keys target the original field and never reserve a new UID',()=>{
 const bytes=Buffer.alloc(12)
 bytes.writeUInt32LE(1)
 bytes.writeUInt32LE(0xABCDE000,4)
 const read=f=>f.endsWith('01.fbs')?bytes:base()
 const source=(modId,uid,key)=>({version:1,identityVersion:1,modId,database:{lang:'en',changes:[{db:1,uid,key,value:20,expected:10}]}})
 const a=source('one','vanilla:fairy:abcde000','hp')
 const b=source('two','ABCDE000','hp')
 const c=source('three','vanilla:fairy:abcde000','jump')
 const result=plan([a,b,c,mod('other')],read)
 assert.equal(result.mods[0].database.changes[0].uid,'ABCDE000')
 assert.notEqual(result.mods[3].database.add[1].uid,'ABCDE000')
 assert.deepEqual(describe(a).markers,describe(b).markers)
 assert.notDeepEqual(describe(a).markers,describe(c).markers)
 assert.deepEqual(plan([a],read).registry.ids,{})
 assert.throws(()=>plan([a],base),/Missing resource vanilla:fairy/)
 assert.throws(()=>plan([mod('vanilla')],read),/Invalid resource owner/)
 assert.throws(()=>plan([source('a','vanilla:spell:abcde000','hp')],read),/Invalid resource/)
 assert.throws(()=>plan([source('a','vanilla:fairy:bad','hp')],read),/Invalid resource/)
})
