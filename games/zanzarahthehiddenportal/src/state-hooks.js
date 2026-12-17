'use strict';
// Steam 743506. Call the installed close/position handler first. The new
// character branch initializes Amy without going through the load handler.
const fs=require('node:fs/promises');
const path=require('node:path');
const {createHash}=require('node:crypto');
const sites=[
  [0x20e19,0x418d35,0x640b00,'89fe',3], // EDI
  [0x20fc5,0x418d35,0x640b10,'',2], // ESI
  [0x610e4,0x420ffe,0x420ffe,'8b760c',1], // slot picker -> Amy
];
const check=ok=>{if(!ok)throw Error('Unsupported game build.');};
async function available(root,verbose=false){
  const file=path.join(root,'System','ZanState.dll');
  try{
    if((await fs.stat(file)).size>1048576)return false;
    const hash=createHash('sha256').update(await fs.readFile(file)).digest('hex');
    if(hash==='89cdb3c12fa6607c5d6085a7abcf323fc016a42ee5805904b0b4612bb78ec3e7')return true;
    if(verbose==='guard')return false;
    if(hash==='4dde18bba797b18be5fda5324a6f09f4fda65a2aa13388083714138fb65537a5')return true;
    if(verbose)return false;
    return hash==='be6979d576e5f911f00eef84a16a3ecd1111580889793693abea9eb206c82233'||hash==='297a7b1db1115b285c165a5ff74944643def72f91561b3f6089e78ba097102a9'||hash===
      'f921405d54c4582249075e7540c27944071d5e828819eaf85215f5565a1255cb';
  }catch(e){if(e.code!=='ENOENT')throw e;return false;}
}
function address(image){
  const count=image.readUInt16LE(0x136);
  if(count!==8&&count!==9)return;
  const header=0x228+(count-2)*40;
  if(image.toString('ascii',header,header+6)!=='.zdraw')return;
  const end=image.readUInt32LE(header+20),va=0x400000+image.readUInt32LE(header+12);
  check(end===(count===8?0x211000:0x212000)&&va===end+0x42f000);
  return {end,va};
}
function call(buf,at,from,to){
  buf[at]=0xe8;buf.writeInt32LE(to-from-5,at+1);
}
// The stock picker calls 460F17 before the transition starts. Auto-load
// has its own existing-slot branch. Command-line loads use the startup slot.
function guardSlots(out,page,va){
  function jump(buf,at,from,to){call(buf,at,from,to);buf[at]=0xe9;}
  for(const at of [0x604ad,0x60f01]){
    check(out[at]===0xe8&&at+0x400005+out.readInt32LE(at+1)===0x460f17);
    call(out,at,at+0x400000,va+0xa17);
  }
  page.write('8b81f4000000',0xa17,'hex'); // selected slot
  call(page,0xa1d,va+0xa1d,va+0xad0);
  page.write('85c07505',0xa22,'hex');
  jump(page,0xa26,va+0xa26,0x460f17);
  page[0xa2b]=0xc3;
  check(out.toString('hex',0xa20bc,0xa20c5)==='a1d0715f0085c07c27');
  call(out,0xa20bc,0x4a20bc,va+0xa2c);
  page.write('a1d0715f0050',0xa2c,'hex');
  call(page,0xa32,va+0xa32,va+0xad0);
  page.write('85c058740383c8ffc3',0xa37,'hex'); // -1 opens the main menu
  if(out.toString('hex',0x1a472b,0x1a4730)==='6a008b4b0c'){
    check(out.toString('hex',0x1a4767,0x1a4771)==='c783b00000000e000000');
    jump(out,0x1a472b,0x5a472b,va+0xa58);
    page.write('31c0',0xa58,'hex');
    call(page,0xa5a,va+0xa5a,va+0xad0);
    page.write('85c00f85',0xa5f,'hex');
    page.writeInt32LE(0x5a4767-(va+0xa67),0xa63);
    page.write('6a008b4b0c',0xa67,'hex');
    jump(page,0xa6c,va+0xa6c,0x5a4730);
  }
  // Event 6 only: the dispatcher returns the blocked flag in saved EAX.
  page.write('9c608bf06a065d',0xad0,'hex');
  jump(page,0xad7,va+0xad7,va+0xb00);
  page.write('ZanStateV2\0',0xc10);
  jump(page,0xb79,va+0xb79,va+0xaf0);
  page.write('83fd06750389431c89dc619dc3',0xaf0,'hex');
}
function install(image,verbose=false,guard=false){
  const section=address(image);check(section);
  const {end,va}=section;
  const out=Buffer.from(image),page=out.subarray(end,end+4096);
  check(page.length===4096&&!page.subarray(0xa00,0xc20).some(Boolean));
  sites.forEach(([at,normal,position,actor,event],i)=>{
    const original=0x400000+at+5+image.readInt32LE(at+1);
    check(image[at]===0xe8&&(original===normal||(va===0x641000&&original===position)));
    const entry=0xa00+i*0x40;
    call(out,at,0x400000+at,va+entry);
    call(page,entry,va+entry,original);
    // Save flags and registers, pass the character's slot and event to dispatch.
    const n=page.write('9c60'+actor+'8bb6900200006a0'+event+'5de9',entry+5,'hex');
    page.writeInt32LE(0xb00-(entry+5+n+4),entry+5+n);
  });
  // Save x87/SSE, resolve the absolute sibling DLL using the game's own imports,
  // call ZanStateV1(event,slot) cdecl, restore the caller even if unavailable.
  page.write('89e381ec4003000083e4f00fae04248dbc24000200006804010000576a00ff1508525a0083f80b724c3dfa00000077458d5407f6807aff5c753b6a0d68000c640052ff15e4515a0057ff15f0515a0085c0750b57ff1580515a0085c0741768100c640050ff1504525a0085c074075655ffd083c4080fae0c2489dc619dc3',0xb00,'hex');
  page.writeUInt32LE(va+0xc00,0xb00+61);
  page.writeUInt32LE(va+0xc10,0xb00+95);
  page.write('ZanState.dll\0',0xc00);
  page.write('ZanStateV1\0',0xc10);
  if(verbose){
    // Both call sites use ECX. Return the original opcode, and tail-call the
    // real camera handler with its stack argument and registers intact.
    check(image.toString('hex',0x8f211,0x8f216)==='e833fdffff'&&image.toString('hex',0x6537c,0x65381)==='e851400000');
    call(out,0x8f211,0x48f211,va+0xaa0);
    page.write('8b41089c608bf133ed',0xaa0,'hex');
    call(page,0xaa9,va+0xaa9,va+0xb80);page[0xaa9]=0xe9;
    call(out,0x6537c,0x46537c,va+0xab0);
    call(page,0xab0,va+0xab0,va+0xac0);
    call(page,0xab5,va+0xab5,0x4693d2);page[0xab5]=0xe9;
    page.write('9c608bf16a015d',0xac0,'hex');
    call(page,0xac7,va+0xac7,va+0xb80);page[0xac7]=0xe9;
    page.write('ZanTraceV1\0',0xae0);
    page.copy(page,0xb80,0xb00,0xb80);
    page.writeUInt32LE(va+0xae0,0xb80+95);
  }
  if(guard)guardSlots(out,page,va);
  return out;
}
function remove(image){
  const section=address(image);
  if(!section)return image;
  const {end,va}=section;
  if(image.toString('ascii',end+0xc00,end+0xc0c)!=='ZanState.dll')return image;
  const clean=Buffer.from(image);
  sites.forEach(([at],i)=>{
    const entry=0xa00+i*0x40;
    const target=va+entry+5+image.readInt32LE(end+entry+1);
    call(clean,at,0x400000+at,target);
  });
  const verbose=image.toString('ascii',end+0xae0,end+0xaea)==='ZanTraceV1';
  if(verbose){
    call(clean,0x8f211,0x48f211,0x48ef49);
    call(clean,0x6537c,0x46537c,0x4693d2);
  }
  const guard=image.toString('ascii',end+0xc10,end+0xc1a)==='ZanStateV2';
  if(guard){
    for(const at of [0x604ad,0x60f01])call(clean,at,at+0x400000,0x460f17);
    clean.write('a1d0715f00',0xa20bc,'hex');
    if(image[end+0xa58]===0x31)clean.write('6a008b4b0c',0x1a472b,'hex');
  }
  clean.fill(0,end+0xa00,end+0xc20);
  check(install(clean,verbose,guard).equals(image));
  return clean;
}
module.exports={install,remove,available,address};
