'use strict';
// Run with the x86 MSVC object compiled using /c /O2 /GS- /Gy- /Zl.
// Only a self-contained .text section with a single entry at offset zero is usable.
const fs = require('node:fs');
const obj = fs.readFileSync(process.argv[2]);
const sections = Array.from({length:obj.readUInt16LE(2)}, (_,i)=>20+i*40)
  .filter(p=>obj.toString('ascii',p,p+5)==='.text');
const [p] = sections;
const start = obj.readUInt32LE(p+20);
const size = obj.readUInt32LE(p+16);
if (obj.readUInt16LE(0)!==0x14c || sections.length!==1 || obj.readUInt16LE(p+32) ||
    !size || size>4032 || start+size>obj.length) throw Error('Expected standalone i386 code');
const file = __dirname+'/ui-cache.js';
const code = obj.toString('base64',start,start+size);
fs.writeFileSync(file,fs.readFileSync(file,'utf8').replace(/const code = Buffer.from\('[^']*'/,
  "const code = Buffer.from('"+code+"'"));
