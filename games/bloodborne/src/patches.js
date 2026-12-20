'use strict';

// BBPort keys patches.json by filename and the XML-decoded Metadata name.
function decode(value) {
  return value.replace(/&(amp|quot|apos|lt|gt|#x[\da-fA-F]+|#\d+);/g, (entity, code) => {
    if (code[0] !== '#') return { amp: '&', apos: "'", quot: '"', lt: '<', gt: '>' }[code];
    const n = Number(code[1] === 'x' ? '0' + code.slice(1) : code.slice(1));
    return n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : entity;
  });
}
function metadata(xml) {
  const clean = xml.replace(/<!--[\s\S]*?-->|<!\[CDATA\[[\s\S]*?\]\]>/g, '');
  if (/<!DOCTYPE/i.test(clean)) return [];
  const ids = [...clean.matchAll(/<ID\s*>([^<]+)<\/ID\s*>/g)];
  if (ids.length && !ids.some(m => /^CUSA(00900|00207|00208|00299|01363|03179|03173|03014|03023)$/.test(m[1].trim())))
    return [];
  const patches = [];
  for (const [, attrs, body] of clean.matchAll(/<Metadata\b((?:[^>"']|"[^"]*"|'[^']*')*)>([\s\S]*?)<\/Metadata\s*>/g)) {
    const data = Object.create(null);
    for (const [, key, , value] of attrs.matchAll(/\s+([\w:-]+)\s*=\s*(["'])(.*?)\2/gs))
      data[key] = decode(value.replace(/[\t\r\n]/g, ' '));
    if (data.AppVer !== '01.09' || (data.AppElf ?? 'eboot.bin') !== 'eboot.bin' ||
        !data.Name?.trim() || !/<Line\b/.test(body)) continue;
    patches.push({ label: data.Name, enabled: /^true$/i.test(data.isEnabled), body });
  }
  return patches;
}

function destination(name, xml) {
  if (/^bbbridge-live-map\.xml$/i.test(name)) return;
  const patches = metadata(xml);
  if (!patches.length) return;
  if (!/^Bloodborne\.xml$/i.test(name)) return name;
  // Never replace the bundled catalogue or import a second copy of it.
  if (patches.length !== 1 || (xml.match(/<Metadata\b/g) || []).length !== 1 ||
      !/<Line\b[^>]*\sAddress\s*=/.test(patches[0].body)) return;
  const label = patches[0].label;
  const slug = label.replace(/[^a-zA-Z0-9_-]+/g, '-').slice(0, 48).replace(/^-+|-+$/g, '');
  const id = require('crypto').createHash('sha256').update(label).digest('hex').slice(0, 12);
  return 'Vortex-' + (slug ? slug + '-' : '') + id + '.xml';
}
module.exports = { destination, metadata };
