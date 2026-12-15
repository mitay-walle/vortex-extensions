'use strict';

// Steam 743506. Scene [Dataset] name UIDs resolve through Data/_fb0x02.fbs.
// Keep names independent of the installed text mod and translate at render time.
const locations = new Map();
for (const [title, ids] of Object.entries({
  'Forest Ruins': [230],
  'White Cathedral': [3600],
  'Endeva': [2411, 3200, 3201, 3202],
  'Arena': [1050],
  'Lava Caves': [2220, 2221, 2225, 2226],
  'Tiralin': [231, 232, 3300, 3301, 3302, 3303, 3304],
  'Dwarf Tower': [2610, 3450, 3451, 3452, 3453, 3454, 3455],
  'Cottage': [2420, 3203],
  'Forest Hut': [212, 3500],
  'London': [2800, 2801],
  'Fairy Garden': [1410, 2400, 2401, 2410, 2412, 2421, 2430, 2431, 2440],
  'Dark Cathedral': [400],
  'Monagham': [2211, 3400, 3401, 3402, 3403, 3404],
  'Great Tree': [1223, 3350, 3351, 3352, 3354],
  'Ice Caves': [2222, 2223],
  'Realm of Clouds': [1030, 1031, 1032, 1040, 1041, 1060],
  'Dunmore': [1243, 3250, 3251, 3252, 3253, 3254],
  'Old Dwarf Factory': [3406],
  'Tiralin Catacombs': [3010, 3011],
  'Mountain Peaks': [1623, 1624, 1625],
  'Misty Swamp': [242, 1213, 1233, 1234, 1242, 1244],
  'Mountain World': [1401, 1402, 1412, 1413, 1422, 1432, 2620],
  'Dark Caves': [1403, 2201, 2210, 2224],
  'Shadow Realm': [611, 621, 622, 623, 820, 830, 840],
  'Enchanted Forest': [203, 210, 211, 220, 221, 241],
})) for (const id of ids) locations.set(id, title);

// Layout references: Helco/zzio Savegame, GameStateMod, InventoryCard and CardId.
// Only parse known layouts. Do not treat truncated inventory data as zero fairies.
function parse(b) {
  let pos = 28;
  function skip(bytes) {
    pos += bytes;
    if (pos > b.length) throw RangeError();
  }
  function word() {
    skip(4);
    return b.readUInt32LE(pos - 4);
  }
  function string() {
    const length = word();
    if (length > 1024) throw RangeError();
    skip(length);
    return b.toString('latin1', pos - length, pos).replace(/\0+$/, '');
  }
  const p = {};
  try {
    string(); string(); skip(8); // date, time and version metadata
    const name = string();
    const seconds = word(), map = word();
    if (word() !== 8) return;
    const scene = word();
    skip(4);
    if (scene <= 9999) p.scene = scene;
    if (/^[ -~]{1,48}$/.test(name)) p.name = name;
    if (seconds < 0x80000000) p.seconds = seconds;
    if (map <= 100) p.map = map;
    const visited = new Set([locations.get(scene)]);
    const scenes = word();
    if (scenes > 10000) return p;
    const sizes = [4, 4, 8, 4, 4, 20, 8];
    for (let i = 0; i < scenes; i++) {
      const match = /^sc_(\d{4})$/i.exec(string());
      if (match) visited.add(locations.get(Number(match[1])));
      const changes = word();
      for (let j = 0; j < changes; j++) {
        const size = sizes[word()];
        if (size === undefined) return p;
        skip(size);
      }
    }
    const items = new Set();
    let fairies = 0;
    const cards = word();
    for (let i = 0; i < cards; i++) {
      const id = word(), type = (id >>> 8) & 255;
      skip(8);
      const amount = word();
      skip(1);
      if (type === 0) {
        if (amount) items.add(id >>> 16);
      } else if (type === 1) skip(8);
      else if (type === 2) {
        skip(88); // stats, four spell requirements, indices, slot, status and HP
        string();
        fairies++;
      } else return p;
    }
    skip(4);
    const pixies = word();
    if (word() !== 49 || pos + 49 * 8 + 4 !== b.length) return p;
    const count = ids => ids.filter(id => items.has(id)).length;
    p.fairies = fairies;
    p.pixies = pixies;
    p.elemental = count([54,55,56,57]);
    p.bones = count([71,72,73]);
    p.cards = count([44,45,46,47,48]);
    // Milestones are evidence of reaching an area or holding quest items.
    // The map percentage is not a story completion percentage.
    if (visited.has('Dark Cathedral')) p.stage = 'Dark Cathedral reached';
    else if (p.bones) p.stage = 'Bone keys {{total}}/3';
    else if (visited.has('Shadow Realm') || items.has(36)) p.stage = 'Shadow Realm reached';
    else if (visited.has('White Cathedral')) p.stage = 'White Cathedral reached';
    else if (p.elemental) p.stage = 'Elemental keys {{total}}/4';
    else if (visited.has('Realm of Clouds') || items.has(35)) p.stage = 'Cloud realm reached';
    else if (p.cards) p.stage = 'Fairy cards {{total}}/5';
    else if (fairies) p.stage = 'First fairy';
    else if (locations.get(scene) === 'London' && scenes <= 2 && !cards && !map) p.stage = 'Prologue';
    else if (visited.has('Fairy Garden') || visited.has('Endeva')) p.stage = 'Journey begins';
  } catch (error) {
    if (!(error instanceof RangeError)) throw error;
  }
  return p;
}

const english = (key, values) => key.replace(/\{\{(\w+)\}\}/g, (_, field) => values[field]);
function formatProgress(p, t = english, detail = false) {
  if (!p) return '—';
  const location = locations.get(p.scene);
  const place = location ? t(location) : p.scene !== undefined && t('Scene {{id}}', {id:p.scene});
  const stage = p.stage && t(p.stage, {total:p.bones || p.elemental || p.cards});
  const fairies = p.fairies !== undefined && t('Fairies {{total}}', {total:p.fairies});
  if (!detail) return [place,stage,fairies].filter(Boolean).join(' · ') || '—';
  const lines = [place,stage && t('Main story · {{stage}}',{stage})];
  if (fairies) {
    lines.push(fairies + ' · ' + t('Pixies {{total}}',{total:p.pixies}));
    for (const [key,total] of [['Fairy cards {{total}}/5',p.cards],['Elemental keys {{total}}/4',p.elemental],['Bone keys {{total}}/3',p.bones]]) {
      if (total && key !== p.stage) lines.push(t(key,{total}));
    }
  }
  if (p.map !== undefined) lines.push(t('Map {{value}}%', {value:p.map}));
  if (p.seconds !== undefined) {
    const time = [Math.floor(p.seconds/3600), Math.floor(p.seconds/60)%60, p.seconds%60]
      .map(value => String(value).padStart(2,'0')).join(':');
    lines.push(t('Playtime {{time}}',{time}));
  }
  return lines.filter(Boolean).join('\n') || '—';
}

function formatUnit(save, t = english) {
  const name = save.progress?.name;
  if (!name) return save.unit;
  const player = name === 'Amy' ? t('Amy') : name;
  return save.kind === 'live' && save.localPlayer ? player : player + ' · ' + save.unit;
}

module.exports = { parse, formatProgress, formatUnit };
