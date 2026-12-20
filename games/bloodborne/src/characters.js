'use strict';
const fs = require('fs/promises');
const path = require('path');

// 1.09 SPRJ0005. The inventory moves with the player's equipment.
// See Bloodborne-save-editor data_handling/offsets.rs and resources/offsets.json.
function character(data) {
  if (data.length !== 1310720) return;
  const face = data.indexOf('FACE', 0xf000);
  if (face < 0) return;
  const start = face - 34028 - 469;
  const name = data
    .toString('utf16le', start + 1, start + 33)
    .split('\0')[0]
    .trim();
  if (!name || /[\u0000-\u001f\ufffd]/.test(name)) return;
  const level = data.readUInt32LE(start - 23);
  const stats = [103, 95, 79, 71, 63, 55].map((n) => data.readUInt32LE(start - n));
  if (
    stats.some((n) => n < 1 || n > 99) ||
    level < 4 ||
    level > 544 ||
    stats.reduce((sum, n) => sum + n, 0) !== level + 50
  )
    return;
  return { name, level, echoes: data.readUInt32LE(start - 19), stats };
}
async function readProgress(file, save) {
  const progress = [];
  for (const n of save.members || []) {
    if (!/^userdata000\d$/.test(n)) continue;
    const player = character(await fs.readFile(path.join(save.root, n)));
    if (player) progress.push({ ...player, slot: Number(n.at(-1)) + 1 });
  }
  return progress;
}
function formatProgress(players, t) {
  return players?.map((p) => t('{{name}} · Level {{level}}', p)).join(', ') || '—';
}
function formatProgressDetails(players, t) {
  return (
    players
      ?.map((p) =>
        t(
          'Slot {{slot}} · {{name}} · Level {{level}} · Echoes {{echoes}} · VIT/END/STR/SKL/BLT/ARC {{values}}',
          { ...p, values: p.stats.join('/') },
        ),
      )
      .join(' • ') || '—'
  );
}
module.exports = { character, readProgress, formatProgress, formatProgressDetails };
