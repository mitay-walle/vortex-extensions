'use strict';
const fs = require('node:fs/promises');
const path = require('node:path');
const { SaveGameAdapter } = require('./save-game-adapter');
const { createSaveProgressReader } = require('./save-progress-reader');

const slot = /^savegame\d{3}\.mps$/i;
const settingsFile = userData => path.join(userData, 'maxpayne-save-locations.json');
const key = folder => path.resolve(folder).toLowerCase();

async function locations(userData, root) {
  try {
    const saved = JSON.parse(await fs.readFile(settingsFile(userData), 'utf8'));
    return saved.filter(folder => typeof folder === 'string' && path.isAbsolute(folder));
  } catch (error) {
    if (error.code === 'ENOENT') return [root];
    throw error;
  }
}

// The length byte at 0x11 precedes the in-game save title. Only read the
// title, leaving the embedded screenshot and the world state untouched.
const readProgress = createSaveProgressReader({
  async readContent(file) {
    const handle = await fs.open(file, 'r');
    try {
      const buf = Buffer.alloc(18 + 255);
      const { bytesRead } = await handle.read(buf, 0, buf.length, 0);
      return buf.subarray(0, bytesRead);
    } finally { await handle.close(); }
  },
  extractProgress(buf) {
    if (buf.length < 18 || buf.readUInt16LE(0) !== 0x10c || buf.length < 18 + buf[17]) return;
    const bytes = buf.subarray(18, 18 + buf[17]);
    const ru = new TextDecoder('windows-1251').decode(bytes);
    const title = /Часть|Глава|Пролог|Эпилог/i.test(ru) ? ru : new TextDecoder('windows-1252').decode(bytes);
    const chapter = title.split(' - ').slice(1).join(' - ').trim();
    if (chapter && !/[\x00-\x1f]/.test(chapter)) return { chapter };
  },
});

class MaxPayneSaves extends SaveGameAdapter {
  getSaveRoot() {
    return path.join(require('vortex-api').util.getVortexPath('documents'), 'Max Payne Savegames');
  }
  getProfileSavePath(userData, profile) {
    if (!/^[\w-]+$/.test(profile) || typeof profile !== 'string') throw new Error('Invalid profile ID.');
    return path.join(userData, 'maxpayne-save-profiles', profile);
  }
  identifySaves(folder, entries) {
    return entries.filter(e => e.isFile() && /\.mps$/i.test(e.name))
      .map(({name}) => ({ name, members: [name] }));
  }
  getSaveVersion() { return 'pc'; }
  getDeduplicationIdentity() { return 'mps'; }
  planSaveCopies(items, existing) {
    const occupied = new Set(existing.map(name => name.toLowerCase()));
    // Reserve requested names first so a conflict cannot consume a free slot
    // requested by another save in this import.
    const reserved = new Set(items.map(item => item.name.toLowerCase()));
    let next = 0;
    return items.map(item => {
      let name = item.name.toLowerCase();
      if (!slot.test(name) || occupied.has(name)) {
        do {
          if (next > 999) throw new Error('No free three-digit Max Payne save slots.');
          name = 'savegame' + String(next++).padStart(3, '0') + '.mps';
        } while (occupied.has(name) || reserved.has(name));
      }
      occupied.add(name);
      return { ...item, destinationName: name };
    });
  }
  async listManagedAccounts(userData, root) {
    return (await locations(userData, root)).map(folder => ({
      path: folder, label: key(folder) === key(root) ? 'Max Payne Savegames' : folder,
      direct: true, versionId: 'pc', localPlayer: key(folder) === key(root),
    }));
  }
  async addManagedAccount(userData, root, folder) {
    if (!(await fs.stat(folder)).isDirectory()) throw new Error('Choose a save folder.');
    const list = await locations(userData, root);
    if (!list.some(item => key(item) === key(folder))) list.push(path.resolve(folder));
    await fs.writeFile(settingsFile(userData), JSON.stringify(list));
    return (await this.listManagedAccounts(userData, root)).find(item => key(item.path) === key(folder));
  }
  async forgetManagedAccount(userData, root, folder) {
    const list = (await locations(userData, root)).filter(item => key(item) !== key(folder));
    await fs.writeFile(settingsFile(userData), JSON.stringify(list));
  }
}
module.exports = {
  gameId: 'maxpayne', gameName: 'Max Payne', executable: 'MaxPayne.exe',
  menuTitle: 'Save Games', pageTitle: 'Save Games', pageId: 'maxpayne-savegames',
  liveSourceName: 'Documents', saveExtension: '.mps', importExtensions: ['mps', 'zip', '7z', 'rar'],
  description: 'Browse local saves, Vortex profile backups and installed save packs.',
  restoreHint: 'Existing files stay in place. Conflicting saves get a free numbered slot. Identical saves are skipped.',
  addLocationTitle: 'Add a Max Payne save folder',
  noLocationsMessage: 'Add a folder to restore Max Payne saves.',
  versions: [{ id: 'pc', folder: '', label: 'PC' }], defaultVersionId: 'pc',
  adapter: Object.assign(new MaxPayneSaves(), { readProgress }),
  formatProgress: progress => progress?.chapter ?? '—',
};
