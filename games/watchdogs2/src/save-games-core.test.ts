import { describe, expect, it } from 'vitest';
import { createRequire } from 'node:module';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const require = createRequire(import.meta.url);
const {
  addManagedAccount,
  adapter,
  forgetManagedAccount,
  getProfileSavePath,
  listManagedAccounts,
  parseSaveProgress,
} = require('../dist/save-games-core.js');

async function createAccount(root, accountId, gameId = '2688') {
  const accountPath = path.join(root, accountId);
  await fs.promises.mkdir(path.join(accountPath, gameId), { recursive: true });
  return accountPath;
}

describe('Watch Dogs 2 save manager helpers', () => {
  it('extracts player progress from save telemetry records', () => {
    const payload = Buffer.from([
      '{"type":"context.start.SaveGame","obj":{"GameProgression":2,"TotalPlayTime":90}}US',
      '{"type":"custom.PlayerProfile","obj":{"StoryComplete":0,"MainMissions":3,"TotalPlayTime":120,"MoneyEarnedTotal":4500,"XpEarnBalance":800}}US',
      '{"type":"custom.TotalFollowers","obj":{"TotalFollowers":7500}}US',
    ].join(''), 'ascii');
    expect(parseSaveProgress(payload)).toEqual({
      storyComplete: 0,
      mainMissions: 3,
      gameProgression: 2,
      totalPlayTime: 120,
      followers: 7500,
      moneyEarned: 4500,
      experience: 800,
    });
  });

  it('returns no progress for unknown save data', () => {
    expect(parseSaveProgress(Buffer.from('not a Watch Dogs save'))).toBeUndefined();
  });

  it('reserves the companion slot and limits restores to three playable slots', async () => {
    const root = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'wd2-slots-'));
    try {
      const saves = ['1.save', '2.save', '2.save', '2.save'].map(name => ({ name }));
      const plans = await adapter.planLiveRestore(saves, root);
      expect(plans.map(plan => plan.targetName)).toEqual(['1.save', '2.save', '3.save', '4.save']);
      await expect(adapter.planLiveRestore([...saves, { name: '3.save' }], root)).rejects.toThrow('three playable slots');
    } finally {
      await fs.promises.rm(root, { recursive: true, force: true });
    }
  });

  it('keeps each Vortex profile and game version in a separate save library', () => {
    expect(getProfileSavePath('C:\\VortexData', 'profile_12-ab', '2688'))
      .toBe(path.join('C:\\VortexData', 'watchdogs2-save-profiles', 'profile_12-ab', '2688'));
    expect(getProfileSavePath('C:\\VortexData', 'profile_12-ab', '3619'))
      .not.toBe(getProfileSavePath('C:\\VortexData', 'profile_12-ab', '2688'));
  });

  it('rejects unsafe profile ids and unknown game versions', () => {
    expect(() => getProfileSavePath('C:\\VortexData', '..\\outside', '2688')).toThrow('Invalid Vortex profile id');
    expect(() => getProfileSavePath('C:\\VortexData', 'profile1', 'unknown')).toThrow('Unsupported Watch Dogs 2 save version');
  });

  it('finds local player saves in redirected Documents and respects hidden locations', async () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'wd2-local-'));
    try {
      const provider = path.join(root, 'ubisoft');
      const docs = path.join(root, 'redirected');
      const game = path.join(docs, 'CPY_SAVES', 'Player', 'UPLAY', '2688');
      fs.mkdirSync(game, { recursive: true });
      fs.writeFileSync(path.join(game, '2.save'), 'current');
      await createAccount(provider, 'account');
      const locations = () => listManagedAccounts(root, provider, docs);
      expect(await locations()).toMatchObject([
        { localPlayer: 'Player', direct: true, path: game, versionId: '2688' }, { id: 'account' },
      ]);
      await forgetManagedAccount(root, provider, game);
      expect(await locations()).toHaveLength(1);
      await addManagedAccount(root, provider, game);
      expect(await locations()).toHaveLength(2);
      expect(fs.readFileSync(path.join(game, '2.save'), 'utf8')).toBe('current');
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });

  it('imports a profile duplicate into a free live slot, refreshes the list and keeps other saves', async () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'wd2-new-slot-'));
    try {
      const { createSaveGameOperations } = require('../dist/save-game-operations.js');
      const config = require('../dist/save-game-config.js');
      const { WatchDogs2SaveAdapter } = require('../dist/save-games-core.js');
      const testAdapter = new WatchDogs2SaveAdapter();
      testAdapter.getSaveRoot = () => path.join(root, 'ubisoft');
      const ops = createSaveGameOperations({ ...config, adapter: testAdapter }, root, root);
      const game = path.join(root, 'CPY_SAVES', 'Player', 'UPLAY', '2688');
      fs.mkdirSync(game, { recursive: true });
      fs.writeFileSync(path.join(game, '1.save'), 'original shared');
      fs.writeFileSync(path.join(game, '2.save'), 'original slot');
      const source = path.join(root, 'mod', '2688', '4.save');
      fs.mkdirSync(path.dirname(source), { recursive: true });
      fs.writeFileSync(source, 'imported');
      const [mod] = await ops.scanInstalledSaveMods({ m: { mod: { name: 'game save' }, installPath: path.join(root, 'mod') } });
      await ops.copyToProfile(mod.files, 'profile');
      expect(await ops.copyToProfile(mod.files, 'profile')).toEqual({ copied: 0, duplicates: 1 });
      const backups = await ops.readProfileSaves([{ id: 'profile', name: 'Default' }]);
      expect(backups).toHaveLength(1);
      expect(backups[0].snapshotTime).toBeInstanceOf(Date);
      const { accounts } = await ops.scanLive();
      const onImport = async rows => ops.restore(await ops.prepareRestore(rows, accounts[0], 'profile'));
      expect(await ops.importFromPath(source, 'profile', { onImport })).toMatchObject({ imported: 1 });
      expect((await ops.scanLive()).liveSaves.map(s => s.name)).toEqual(['1.save', '2.save', '4.save']);
      expect(await onImport(mod.files)).toMatchObject({ imported: 0, duplicates: 1 });
      let temporary;
      const restoreZip = () => ops.importFromPath('test.zip', 'profile', {
        extractArchive: async (_archive, folder) => {
          temporary = folder;
          fs.mkdirSync(path.join(folder, '2688'));
          fs.writeFileSync(path.join(folder, '2688', '3.save'), 'archive slot');
        }, onImport,
      });
      expect(await restoreZip()).toMatchObject({ imported: 1 });
      expect(fs.existsSync(temporary)).toBe(false);
      expect(['1', '2', '3', '4'].map(id => fs.readFileSync(path.join(game, id + '.save'), 'utf8')))
        .toEqual(['original shared', 'original slot', 'archive slot', 'imported']);
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });

  it('manages account folder locations without deleting their save files', async () => {
    const root = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'wd2-accounts-'));
    try {
      const userData = path.join(root, 'user-data');
      const defaultRoot = path.join(root, 'ubisoft', 'savegames');
      const accountPath = await createAccount(path.join(root, 'external'), 'account-1234');
      const savePath = path.join(accountPath, '2688', '1.save');
      await fs.promises.writeFile(savePath, 'save');

      await addManagedAccount(userData, defaultRoot, accountPath);
      expect(await listManagedAccounts(userData, defaultRoot)).toMatchObject([
        { path: accountPath, label: 'Ubisoft account · unt-1234' },
      ]);
      await forgetManagedAccount(userData, defaultRoot, accountPath);
      expect(await listManagedAccounts(userData, defaultRoot)).toEqual([]);
      expect(await fs.promises.readFile(savePath, 'utf8')).toBe('save');
    } finally {
      await fs.promises.rm(root, { recursive: true, force: true });
    }
  });

  it('can forget and re-add an automatically discovered account', async () => {
    const root = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'wd2-discovered-account-'));
    try {
      const userData = path.join(root, 'user-data');
      const saveRoot = path.join(root, 'savegames');
      const accountPath = await createAccount(saveRoot, '1234abcd-0000-0000-0000-12345678abcd');
      const initial = await listManagedAccounts(userData, saveRoot);
      expect(initial).toHaveLength(1);
      await forgetManagedAccount(userData, saveRoot, accountPath);
      expect(await listManagedAccounts(userData, saveRoot)).toEqual([]);
      await addManagedAccount(userData, saveRoot, accountPath);
      expect(await listManagedAccounts(userData, saveRoot)).toHaveLength(1);
    } finally {
      await fs.promises.rm(root, { recursive: true, force: true });
    }
  });

  it('deduplicates within a slot while preserving distinct slots with identical content', async () => {
    const root = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'wd2-deduplicate-'));
    try {
      const source = path.join(root, 'source');
      const destination = path.join(root, 'profile');
      await fs.promises.mkdir(source, { recursive: true });
      const imports = [];
      for (const [name, content] of [['1.save', 'same'], ['2.save', 'same'], ['3.save', 'different']]) {
        const filePath = path.join(source, name);
        await fs.promises.writeFile(filePath, content);
        imports.push({ name, path: filePath });
      }

      const first = await adapter.copyUniqueSaves(imports, destination);
      expect(first.planned.map(item => item.name)).toEqual(['1.save', '2.save', '3.save']);
      expect(first.duplicates).toBe(0);
      const second = await adapter.copyUniqueSaves(imports, destination);
      expect(second.planned).toEqual([]);
      expect(second.duplicates).toBe(3);
      expect((await adapter.listProfileSaves(destination)).map(save => save.name)).toEqual(['1.save', '2.save', '3.save']);
    } finally {
      await fs.promises.rm(root, { recursive: true, force: true });
    }
  });

  it('finds numbered saves and reads the game id from archive folders', async () => {
    const root = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'wd2-save-'));
    try {
      await fs.promises.mkdir(path.join(root, '2688'), { recursive: true });
      await fs.promises.writeFile(path.join(root, '2688', '4.save'), 'save');
      await fs.promises.writeFile(path.join(root, 'notes.txt'), 'ignore');
      expect(await adapter.collectSaveFiles(root)).toMatchObject([{ name: '4.save', versionId: '2688' }]);
    } finally {
      await fs.promises.rm(root, { recursive: true, force: true });
    }
  });
});
