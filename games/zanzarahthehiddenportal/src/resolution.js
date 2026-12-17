'use strict';
// Adapted from Albeoris/ZanzarahResolutionPatcher bdd5d1f93af3da5e8fc64becc80ab50bd11eb2f5.
// See LICENSE-Albeoris.txt. Only the exact Steam image gets the automatic FOV changes.
const { createHash } = require('crypto');
const stock = ['640x480', '800x600', '1024x768'];
const steam = '1e90cb72ab83c88c74bf3488d9c9e56dd9fd18abf6e66c4fe98f375b9f6e2cdc';
const hash = data => createHash('sha256').update(data).digest('hex');
const trailer = Buffer.from('030000000000010000005a5a5250', 'hex');

function parse(values) {
  const modes = values.map(value => {
    const m = /^(\d{1,5})\s*[x×]\s*(\d{1,5})$/i.exec(String(value).trim());
    if (!m || m.slice(1).some(n => +n < 1 || +n > 65535))
      throw Error('Enter width x height, for example 1920x1080. Each number must be 1–65535.');
    return Number(m[1]) + 'x' + Number(m[2]);
  });
  if (modes.length !== 3 || new Set(modes).size !== 3) throw Error('Choose three distinct resolutions.');
  return modes;
}

// The selected display index lives in game.cfg. Keep that index usable on
// every monitor by giving all three slots the desktop's aspect ratio.
function desktopModes(w,h) {
  if(!Number.isInteger(w)||!Number.isInteger(h)||w<800||h<600||w>16384||h>16384||w*3<h*4)return;
  const ratio=w/h;
  const heights=[Math.min(720,Math.round(h*0.75)),Math.min(1080,Math.round(h*0.9)),h];
  return heights.map((height,i)=>{
    if(i===2)return w+'x'+h;
    const y=height-height% (w*9===h*16?9:2);
    return Math.round(y*ratio)+'x'+y;
  });
}

function record(mode) {
  const [width, height] = mode.split('x').map(Number);
  const bytes = Buffer.alloc(6);
  bytes.writeUInt32LE(width);
  bytes.writeUInt16LE(height, 4);
  return bytes;
}

// Six tables repeat the same relative layout. Standalone occurrences (e.g. two
// extra 1024x768 literals in Steam) must never be treated as menu entries.
function tables(image, modes) {
  const hits = modes.map(mode => {
    const pattern = record(mode);
    const list = [];
    for (let i = image.indexOf(pattern); i >= 0; i = image.indexOf(pattern, i + 6)) {
      if (list.length >= 256) throw Error('Too many resolution candidates.');
      list.push(i);
    }
    return list;
  });
  const layouts = new Map();
  for (let a = 0; a < 2; a++) for (let b = a + 1; b < 3; b++) {
    const shifts = new Map();
    for (const x of hits[a]) for (const y of hits[b]) {
      if (!shifts.has(y - x)) shifts.set(y - x, []);
      shifts.get(y - x).push(x);
    }
    for (const [shift, offsets] of shifts) {
      if (offsets.length !== 6) continue;
      const key = offsets.map(x => x - offsets[0]).join();
      if (!layouts.has(key)) layouts.set(key, new Map());
      const layout = layouts.get(key);
      for (const [slot, values] of [[a, offsets], [b, offsets.map(x => x + shift)]]) {
        if (layout.has(slot) && layout.get(slot).join() !== values.join()) layout.ambiguous = true;
        layout.set(slot, values);
      }
    }
  }
  const matches = [...layouts.values()].filter(l => !l.ambiguous && l.size === 3);
  if (matches.length !== 1) throw Error('Cannot identify all three resolution tables safely. Check zanthp.exe.');
  const result = modes.map((_, i) => matches[0].get(i));
  const all = result.flat().sort((a,b) => a-b);
  if (all.some((x,i) => i && x < all[i-1]+6)) throw Error('Overlapping resolution records.');
  return result;
}

function inspect(bytes) {
  if (bytes.length < 512 || bytes.toString('ascii', 0, 2) !== 'MZ') throw Error('Invalid zanthp.exe.');
  const pe = bytes.readUInt32LE(60);
  if (pe + 248 > bytes.length || bytes.readUInt32LE(pe) !== 0x4550 ||
      bytes.readUInt16LE(pe+4) !== 0x14c || bytes.readUInt16LE(pe+24) !== 0x10b)
    throw Error('Expected the 32-bit Windows edition of ZanZarah.');
  const tagged = bytes.subarray(-4).equals(trailer.subarray(-4));
  let modes = stock;
  if (tagged) {
    if (!bytes.subarray(-14).equals(trailer)) throw Error('Unsupported ZZRP metadata.');
    const data = bytes.subarray(-32);
    modes = parse([0,6,12].map(i => data.readUInt32LE(i) + 'x' + data.readUInt16LE(i+4)));
  }
  const image = tagged ? bytes.subarray(0,-32) : bytes;
  const offsets = tables(image, modes);
  const normalized = Buffer.from(image);
  offsets.forEach((list,i) => list.forEach(pos => record(stock[i]).copy(normalized, pos)));
  const firstSection = pe + 24 + image.readUInt16LE(pe+20);
  const count = image.readUInt16LE(pe+6);
  if (!count || count > 96 || firstSection + count*40 > image.length) throw Error('Invalid game section table.');
  let existingFov = false;
  for (let i=0; i<count; i++) {
    const start = firstSection + i*40;
    if (image.subarray(start, start+8).equals(Buffer.from('.fovfix\0'))) existingFov = true;
  }
  const digest = hash(normalized);
  const supported = digest === steam || digest === '45d0aacf0290209e48468e58e2dc8ac8527412f401ef814b984f00ff6d10798a';
  return { image, modes, offsets, existingFov, canFix: digest === steam, supported };
}

// Fixed delta from the upstream 743506 reference output. Never apply to other builds.
function steamFov(image) {
  const output = Buffer.concat([image, Buffer.alloc(4096)]);
  output.writeUInt16LE(7, 0x136);
  output.writeUInt32LE(0x241000, 0x180);
  output.write('.fovfix', 0x318, 'ascii');
  [0x100, 0x240000, 4096, image.length].forEach((value,i) => output.writeUInt32LE(value, 0x320+i*4));
  output.writeUInt32LE(0x60000020, 0x33c);
  output.fill(0xcc, 0x755f, 0x755f+42);
  output.write('e99c8a2300', 0x755f, 'hex');
  output.write('5589E583EC085689CE8B45088B550C3D0000803F752781FA0000403F751F833D68AC6100007E16DB056CAC6100DB0568AC6100DEF9D84D0CD95DF8EB038945F88955FC8D45F850FF7618B8D09F4E00FFD083C4088946185EC9C20800', image.length, 'hex');
  return output;
}

function patch(bytes, values, automatic) {
  const modes = parse(values);
  const { image, offsets, canFix, existingFov } = inspect(bytes);
  if (automatic && !existingFov && !canFix) throw Error('Automatic FOV requires the verified Steam build.');
  const result = automatic && !existingFov ? steamFov(image) : Buffer.from(image);
  const records = modes.map(record);
  offsets.forEach((list,i) => list.forEach(pos => records[i].copy(result, pos)));
  const out = Buffer.concat([result, ...records, trailer]);
  const check = inspect(out);
  if (JSON.stringify(check.offsets) !== JSON.stringify(offsets)) throw Error('Resolution verification failed.');
  return out;
}

function manualFov(mode) {
  const [w,h] = mode.split('x').map(Number);
  return 'fov ' + Math.max(1, Math.round(15*w/h))*50 + ',750';
}
module.exports = { desktopModes, stock, inspect, parse, patch, manualFov, hash };
