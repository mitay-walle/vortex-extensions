import { afterEach, describe, expect, it, vi } from 'vitest';
import * as fs from 'node:fs';
import * as path from 'node:path';
import * as os from 'node:os';
import { createRequire } from 'node:module';
import * as hooks from './hooks';

const { createDeploymentHandler, installerOptions, registerShortcuts } = createRequire(import.meta.url)('./integration.js');
const folders: string[] = [];
afterEach(() => {
  for (const dir of folders.splice(0)) fs.rmSync(dir, { recursive: true, force: true });
});

function fixture() {
  const game = fs.mkdtempSync(path.join(os.tmpdir(), 'wd2-deploy-'));
  folders.push(game);
  const data = path.join(game, 'data_win64');
  fs.mkdirSync(data);
  const profile = { id: 'one', gameId: 'watchdogs2' };
  const notices = new Map<string, any>();
  const downloads: Record<string, unknown> = {};
  const mods: Record<string, unknown> = {};
  const state = {
    settings: { gameMode: { discovered: { watchdogs2: { path: game } } } },
    persistent: { profiles: { one: profile }, downloads: { files: downloads }, mods: { watchdogs2: mods } },
  };
  const api = {
    getState: () => state,
    sendNotification: (item: any) => notices.set(item.id, item),
    dismissNotification: (id: string) => notices.delete(id),
    showDialog: vi.fn(), showErrorNotification: vi.fn(), runExecutable: vi.fn(),
    events: { emit: vi.fn((name: string, ...args: any[]) => {
      if (name === 'start-download') args[3](null, 'new-download');
      if (name === 'start-install-download') args[2](null, 'new-mod');
      return true;
    }) },
  };
  const vortex = {
    selectors: { activeProfile: () => profile, discoveryByGame: () => ({ path: game }),
      activeGameId: () => profile.gameId, downloadPathForGame: () => game },
    actions: { setModsEnabled: vi.fn() },
    util: { opn: vi.fn(), SevenZip: class {}, UserCanceled: class extends Error {}, getVortexPath: () => game },
  };
  const handle = createDeploymentHandler(api, vortex, hooks);
  const deploy = (files: string[], type = '') => handle('one', { [type]: files.map(relPath => ({ relPath })) });
  const click = (id: string) => notices.get('watchdogs2-' + id).actions[0].action();
  return { game, data, api, vortex, notices, profile, downloads, mods, deploy, click };
}

describe('Watch Dogs 2 Vortex integration', () => {
  it('respects cancelled and unattended choices', async () => {
    const { api, vortex } = fixture();
    const opts = installerOptions(api, vortex.util, false);
    api.showDialog.mockResolvedValueOnce({ action: 'Install', input: { folder1: true } });
    expect(await opts.choose(['A', 'B'])).toBe('B');
    api.showDialog.mockResolvedValueOnce({ action: 'Cancel' });
    await expect(opts.choose(['A', 'B'])).rejects.toBeInstanceOf(vortex.util.UserCanceled);
    expect(installerOptions(api, vortex.util, true).choose).toBeUndefined();
  });

  it('offers ScriptHook only while missing and clears obsolete notices', async () => {
    const { deploy, click, vortex, game, notices } = fixture();
    await deploy(['mod/main.lua'], 'watchdogs2-script');
    await click('scripthook');
    expect(vortex.util.opn.mock.calls[0][0]).toMatch(/ScriptHook-Installer/);
    fs.mkdirSync(path.join(game, 'bin/ScriptHook'), { recursive: true });
    fs.writeFileSync(path.join(game, 'bin/ScriptHook/core.dll'), '');
    await deploy(['bin/ScriptHook/data/scripts/mod/main.lua']);
    expect(notices.size).toBe(0);
  });

  it('reuses the existing Nexus download after a click, without redownloading', async () => {
    const { deploy, click, api, downloads, vortex } = fixture();
    downloads.cached = { state: 'finished', game: ['watchdogs2'], modInfo: { nexus: { ids: { modId: 385 } } } };
    await deploy(['generated/weather.lib'], 'watchdogs2-redirectordata');
    expect(api.events.emit).not.toHaveBeenCalled();
    await click('redirector-missing');
    expect(api.events.emit).toHaveBeenCalledExactlyOnceWith('start-install-download', 'cached',
      { allowAutoEnable: false }, expect.any(Function));
    expect(vortex.actions.setModsEnabled).toHaveBeenCalledWith(api, 'one', ['new-mod'], true, expect.anything());
  });

  it('refuses stale actions after a profile switch', async () => {
    const { deploy, click, profile, api, vortex } = fixture();
    await deploy(['data_win64/RedirectorData/ui/icon.xbt']);
    profile.id = 'two';
    await click('redirector-missing');
    expect(api.events.emit).not.toHaveBeenCalled();
    expect(vortex.actions.setModsEnabled).not.toHaveBeenCalled();
    expect(api.showErrorNotification).toHaveBeenCalled();
  });

  it('offers the official manager download for package mods and reuses an installed loader', async () => {
    const { deploy, click, mods, api, vortex } = fixture();
    await deploy(['package.zip'], 'watchdogs2-package');
    await click('packages');
    expect(api.events.emit.mock.calls[0][1][0]).toMatch(/^https:\/\/github.com\/rootCBR\/DisruptManager\/releases\/download\//);
    mods.manager = { type: 'watchdogs2-loader', state: 'installed' };
    api.events.emit.mockClear();
    await deploy(['Disrupt_Manager/Watch Dogs 2/package.zip']);
    await click('packages');
    expect(api.events.emit).not.toHaveBeenCalled();
    expect(vortex.actions.setModsEnabled).toHaveBeenLastCalledWith(api, 'one', ['manager'], true, expect.anything());
  });

  it('blocks packed mods, partial archives and hardlinks without touching the staged file', async () => {
    const { deploy, data, notices, api } = fixture();
    const pkg = 'Disrupt_Manager/Watch Dogs 2/package.zip';
    const blocked = () => expect(notices.get('watchdogs2-packages').actions).toBeUndefined();
    await deploy([pkg, 'data_win64/patch3.fat']);
    blocked();
    fs.writeFileSync(path.join(data, 'patch3.dat'), 'live');
    await deploy([pkg]);
    blocked();
    fs.linkSync(path.join(data, 'patch3.dat'), path.join(data, 'patch3.fat'));
    await deploy([pkg]);
    blocked();
    expect(fs.readFileSync(path.join(data, 'patch3.dat'), 'utf8')).toBe('live');
    expect(api.runExecutable).not.toHaveBeenCalled();
    await deploy([]);
    expect(notices.size).toBe(0);
  });

  it('seeds only on explicit manager launch and preserves an existing pair', async () => {
    const { deploy, click, data, game, api } = fixture();
    const fat = path.join(data, 'patch3.fat');
    const dat = path.join(data, 'patch3.dat');
    const exe = path.join(game, 'Disrupt_Manager/DisruptManager.exe');
    fs.mkdirSync(path.dirname(exe));
    fs.writeFileSync(exe, '');
    await deploy(['package.zip'], 'watchdogs2-package');
    expect(fs.existsSync(fat)).toBe(false);
    await click('packages');
    expect(api.runExecutable).toHaveBeenCalledWith(exe, [], expect.objectContaining({ cwd: path.dirname(exe) }));
    expect(fs.readFileSync(fat).toString('hex')).toBe('355441460b00000001064600ffffffffffffffff000000000000000000000000');
    expect(fs.statSync(dat).size).toBe(0);
    fs.writeFileSync(dat, 'manual file');
    api.showDialog.mockResolvedValue({ action: 'Cancel' });
    await click('packages');
    expect(api.runExecutable).toHaveBeenCalledTimes(1);
    expect(fs.readFileSync(dat, 'utf8')).toBe('manual file');
  });

  it('links to our own bug tracker and finds the real config filename', async () => {
    const { api, vortex, game } = fixture();
    const config = path.join(game, 'My Games/Watch_Dogs 2/WD2_GamerProfile.xml');
    fs.mkdirSync(path.dirname(config), { recursive: true });
    fs.writeFileSync(config, '');
    const registerAction = vi.fn();
    registerShortcuts({ api, registerAction }, vortex, { getSaveRoot: () => game });
    for (const args of registerAction.mock.calls) await args[5]();
    expect(vortex.util.opn).toHaveBeenCalledWith(config);
    expect(vortex.util.opn).toHaveBeenCalledWith('https://www.nexusmods.com/site/mods/2622?tab=bugs');
  });
});
