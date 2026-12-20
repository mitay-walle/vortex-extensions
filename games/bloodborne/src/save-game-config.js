'use strict';
const fs = require('fs/promises');
const path = require('path');
const { randomUUID, createHash } = require('crypto');
const { SaveGameAdapter } = require('./save-game-adapter');
const slot = /^(userdata|backup)00(0\d|10)$/;
const extra = (user) => path.join(user, 'bloodborne-folders.json');
async function extras(user) {
  try {
    return JSON.parse(await fs.readFile(extra(user), 'utf8'));
  } catch (e) {
    if (e.code === 'ENOENT') return [];
    throw e;
  }
}
async function dirs(root) {
  try {
    return (await fs.readdir(root, { withFileTypes: true }))
      .filter((d) => d.isDirectory())
      .map((d) => path.join(root, d.name));
  } catch (e) {
    if (e.code === 'ENOENT') return [];
    throw e;
  }
}
async function stamp(folder) {
  const hash = createHash('sha256');
  if ((await fs.lstat(folder)).isSymbolicLink()) throw Error(folder);
  for (const name of (await fs.readdir(folder)).sort()) {
    const file = path.join(folder, name);
    if (!slot.test(name) || !(await fs.lstat(file)).isFile()) throw Error(file);
    hash.update(name).update(await fs.readFile(file));
  }
  return hash.digest('hex');
}
class Saves extends SaveGameAdapter {
  constructor(game, t) {
    super();
    this.game = game;
    this.t = t;
  }
  getSaveRoot() {
    return path.resolve(this.game(), '../bbport-windows/user/savedata');
  }
  getProfileSavePath(user, id) {
    return path.join(user, 'bloodborne', 'profiles', id, 'saves');
  }
  async identifySaves(folder, entries) {
    const members = entries
      .filter((e) => e.isFile() && slot.test(e.name))
      .map((e) => e.name)
      .sort();
    if (!members.includes('userdata0010') || !members.some((n) => /^userdata000\d$/.test(n))) return [];
    for (const n of members)
      if ((await fs.lstat(path.join(folder, n))).size !== (n.endsWith('0010') ? 262144 : 1310720)) return [];
    return [{ name: 'userdata0010', members, versionId: 'bbport' }];
  }
  listProfileSaves(folder) {
    return this.collectSaveFiles(folder);
  }
  planSaveCopies(items) {
    return items.map((item) => ({ ...item, destinationFolder: randomUUID() }));
  }
  async listManagedAccounts(user, root) {
    const locations = new Set(await extras(user));
    for (const account of await dirs(root))
      for (const title of await dirs(account)) {
        const folder = path.join(title, 'SPRJ0005');
        if ((await dirs(title)).includes(folder)) locations.add(folder);
      }
    return [...locations].map((folder) => ({
      path: folder,
      label: path.relative(root, folder),
      versionId: 'bbport',
      direct: true,
      localPlayer: folder.startsWith(root + path.sep),
    }));
  }
  async addManagedAccount(user, root, folder) {
    if (path.basename(folder) !== 'SPRJ0005' || !(await fs.lstat(folder)).isDirectory())
      throw Error(this.t('Choose a SPRJ0005 folder.'));
    await fs.writeFile(extra(user), JSON.stringify([...new Set([...(await extras(user)), folder])]));
    return (await this.listManagedAccounts(user, root)).find((a) => a.path === folder);
  }
  async forgetManagedAccount(user, root, folder) {
    await fs.writeFile(extra(user), JSON.stringify((await extras(user)).filter((p) => p !== folder)));
  }
  async planLiveRestore(items, folder) {
    if (items.length !== 1 || path.basename(folder) !== 'SPRJ0005')
      throw Error(this.t('Select one complete save set.'));
    return { item: items[0], before: await stamp(folder) };
  }
  async restoreLiveSaves({ item, before }, folder, backup) {
    if (!item.members?.every((n) => slot.test(n))) throw Error(this.t('Select one complete save set.'));
    const old = await this.listSaves(folder);
    if (!old.length && (await fs.readdir(folder)).length)
      throw Error(this.t('Incomplete live save. Restore cancelled.'));
    if (old.length) {
      await this.copyUniqueSaves(old, backup);
      let verified = false;
      for (const saved of await this.listProfileSaves(backup)) {
        if ((await stamp(saved.root)) === before) {
          verified = true;
          break;
        }
      }
      if (!verified) throw Error(this.t('Save changed. Restore cancelled.'));
    }
    const tmp = await fs.mkdtemp(folder + '.new-');
    const previous = folder + '.old-' + randomUUID();
    try {
      await this.copySaveUnit(item, tmp);
      if (!(await this.listSaves(tmp)).length || (await stamp(folder)) !== before)
        throw Error(this.t('Save changed. Restore cancelled.'));
      if ((await stamp(tmp)) === before) return { planned: [], duplicates: 1 };
      await fs.rename(folder, previous);
      try {
        if ((await stamp(previous)) !== before) throw Error(this.t('Save changed. Restore cancelled.'));
        await fs.rename(tmp, folder);
      } catch (e) {
        await fs.rename(previous, folder);
        throw e;
      }
      if ((await stamp(previous)) === before) await fs.rm(previous, { recursive: true });
      return { planned: [item], duplicates: 0 };
    } finally {
      await fs.rm(tmp, { recursive: true, force: true });
    }
  }
}
module.exports = (game, t) => ({
  gameId: 'bloodborne',
  gameName: 'Bloodborne',
  executable: 'bb-probe.exe',
  menuTitle: 'Save Games',
  pageTitle: 'Save Games',
  liveSourceName: 'BBPort',
  saveExtension: 'SPRJ0005',
  importExtensions: ['zip', '7z', 'rar'],
  description: 'Each entry contains the character files and their shared index.',
  restoreHint:
    'Close the game. Restore replaces the entire set, including other characters, after a profile backup.',
  addLocationTitle: 'Choose a SPRJ0005 folder.',
  noLocationsMessage: 'No SPRJ0005 saves found.',
  versions: [{ id: 'bbport', label: 'BBPort', folder: '' }],
  adapter: Object.assign(new Saves(game, t), { readProgress: require('./characters').readProgress }),
  formatProgress: require('./characters').formatProgress,
  formatProgressDetails: require('./characters').formatProgressDetails,
});
