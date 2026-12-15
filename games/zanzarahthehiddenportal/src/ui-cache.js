'use strict';
// Steam 743506. Generated from ui-cache.cpp by compile-cache.cjs.
const code = Buffer.from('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', 'base64');
const clip = 0x107582;
const clipCall = Buffer.from('e829feffff','hex');
const dispatch = 0x1076e6;
const original = Buffer.from('83fa100f84b101000083fa180f84e800000083fa20742c','hex');
const cacheRva = 0x242000;
const cacheBytes = 4*0x620000;

function branch(bytes, at, target) {
  bytes[at] = 0xe9;
  bytes.writeInt32LE(target-at-5,at+1);
}

function install(image) {
  const count = image.readUInt16LE(0x136);
  const header = 0x228+count*40;
  const rva = image.readUInt32LE(0x180);
  const end = count===6 ? 0x211000 : 0x212000;
  if (![6,7].includes(count) || rva!==end+0x2f000 ||
      ![end,end+32].includes(image.length) || image.subarray(header,header+80).some(Boolean) ||
      !image.subarray(clip,clip+5).equals(clipCall) ||
      !image.subarray(dispatch,dispatch+original.length).equals(original)) throw Error('Unsupported game build.');
  const out = Buffer.concat([image.subarray(0,end),Buffer.alloc(4096),image.subarray(end)]);
  out.writeUInt16LE(count+2,0x136);
  out.writeUInt32LE(cacheRva+cacheBytes,0x180);
  // Separate read/execute code from zero-initialized, process-local read/write rows.
  out.write('.zdraw',header);
  out.writeUInt32LE(cacheRva-rva,header+8);
  out.writeUInt32LE(rva,header+12);
  out.writeUInt32LE(4096,header+16);
  out.writeUInt32LE(end,header+20);
  out.writeUInt32LE(0x60000020,header+36);
  out.write('.zrows',header+40);
  out.writeUInt32LE(cacheBytes,header+48);
  out.writeUInt32LE(cacheRva,header+52);
  out.writeUInt32LE(0xc0000080,header+76);
  branch(out,dispatch,rva);
  // pushad, draw(ebp,edx), restore original registers. On a miss outside
  // supported dimensions replay the original depth dispatch and clipping path.
  const page = out.subarray(end,end+4096);
  page.write('605255e83800000083c40885c0617405',0,'hex');
  branch(page,16,0x1076fd-rva);
  page.write('83fa100f84',21,'hex');
  page.writeInt32LE(0x1078a0-rva-30,26);
  page.write('83fa180f84',30,'hex');
  page.writeInt32LE(0x1077e0-rva-39,35);
  page.write('83fa200f84',39,'hex');
  page.writeInt32LE(0x107729-rva-48,44);
  branch(page,48,0x1076fd-rva);
  if (code.length>0x900-64) throw Error('Unsupported game build.');
  code.copy(page,64);
  // Both renderers use the same clipping call. Restore the caller's stack
  // and registers, then continue with the native surface selection.
  branch(out,clip,rva+0x900);
  page.write('83c408606a0055e8',0x900,'hex');
  page.writeInt32LE(64-0x90c,0x908);
  page.write('83c40885c06174088b45c4',0x90c,'hex');
  branch(page,0x917,0x1075e3-rva);
  branch(page,0x91c,0x107a40-rva);
  return out;
}

function remove(image) {
  const count = image.readUInt16LE(0x136)-2;
  if (![6,7].includes(count)) return image;
  const header = 0x228+count*40;
  const end = count===6 ? 0x211000 : 0x212000;
  const clean = Buffer.concat([image.subarray(0,end),image.subarray(end+4096)]);
  clean.writeUInt16LE(count,0x136);
  clean.writeUInt32LE(end+0x2f000,0x180);
  clean.fill(0,header,header+80);
  original.copy(clean,dispatch);
  clipCall.copy(clean,clip);
  const expected = install(clean);
  // 0.0.18 through 0.0.20 cached only software rows. Require an exact
  // match for the old code, header and original clip call before migration.
  const prior = image.subarray(end+64,end+4096);
  const digest = require('node:crypto').createHash('sha256').update(prior).digest('hex');
  if (['3fcf41ad777f6ba7e7505d09cd3206b4dba8d73ac2ebf34450a2e08de65d1595',
       '796533f0409d30a4242eb03a52be76183aff320939dae70543f53aab0cef2cbb'].includes(digest)) {
    prior.copy(expected,end+64);
    clipCall.copy(expected,clip);
  }
  if (!expected.equals(image)) throw Error('Unsupported game build.');
  return clean;
}
module.exports = {install,remove};
