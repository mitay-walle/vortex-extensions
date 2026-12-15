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
function install(image,verbose=false){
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
  clean.fill(0,end+0xa00,end+0xc20);
  check(install(clean,verbose).equals(image));
  return clean;
}
module.exports={install,remove,available,address};
