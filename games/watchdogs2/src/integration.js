'use strict';

const fs = require('node:fs');
const path = require('node:path');
const translate = api => key => api.translate?.(key, { ns: api.NAMESPACE }) ?? key;
const GAME = 'watchdogs2';
const MANAGER = 'Disrupt_Manager/DisruptManager.exe';
const RELEASES = 'https://github.com/rootCBR/DisruptManager/releases';
const REDIRECTOR = 'https://www.nexusmods.com/watchdogs2/mods/385';
const SCRIPT_INSTALLER = 'https://cdn.nomad-group.net/nomadapps/wd2sh/build_depot/prod/installer/Watch_Dogs2-ScriptHook-Installer_r185.exe';
const SITE = 'https://www.nexusmods.com/site/mods/2622';

function installerOptions(api, util, unattended) {
  const t = translate(api);
  const zip = new util.SevenZip();
  if (unattended) return { zip };
  return {
    zip,
    async choose(folders) {
      const choices = folders.map((folder, i) => ({ id: 'folder' + i, text: folder, value: i === 0 }));
      const result = await api.showDialog('question', t('Choose a Watch Dogs 2 variant'),
        { text: t('Install files from one of these folders.'), choices }, [{ label: t('Cancel') }, { label: t('Install') }]);
      const index = choices.findIndex(item => result.input?.[item.id]);
      if (result.action !== t('Install') || index < 0) throw new util.UserCanceled();
      return folders[index];
    },
    async confirmRoot(files) {
      const result = await api.showDialog('question', t('Unknown Watch Dogs 2 layout'), {
        text: t('Check the mod instructions. Install these files relative to the game folder?') + '\n\n'
          + files.slice(0, 10).join('\n') + (files.length > 10 ? '\n…' : ''),
      }, [{ label: t('Cancel') }, { label: t('Install') }]);
      if (result.action !== t('Install')) throw new util.UserCanceled();
      return true;
    },
  };
}

function registerShortcuts(context, { selectors, util }, adapter) {
  const api = context.api;
  const config = () => {
    const dir = path.join(util.getVortexPath('documents'), 'My Games', 'Watch_Dogs 2');
    return ['WD2_GamerProfile.xml', 'GamerProfile.xml'].map(name => path.join(dir, name))
      .find(file => fs.existsSync(file)) || dir;
  };
  const links = [
    ['Get WD2 Redirector', () => REDIRECTOR],
    ['Open Config File', config],
    ['Open Save Folder', () => adapter.getSaveRoot()],
    ['Open Downloads Folder', () => selectors.downloadPathForGame(api.getState(), GAME)],
    ['Open PCGamingWiki Page', () => 'https://www.pcgamingwiki.com/wiki/Watch_Dogs_2'],
    ['Open Nexus Mods Page', () => 'https://www.nexusmods.com/watchdogs2/mods'],
    ['Open SteamDB Page', () => 'https://steamdb.info/app/447040/'],
    ['View Changelog', () => SITE + '?tab=logs'],
    ['Submit Bug Report', () => SITE + '?tab=bugs'],
  ];
  links.forEach(([title, target], index) => {
    context.registerAction('mod-icons', 200 + index, 'open-ext', {}, title, async () => {
      try { await util.opn(target()); }
      catch (err) { api.showErrorNotification(translate(api)(title), err, { allowReport: false }); }
    }, () => selectors.activeGameId(api.getState()) === GAME);
  });
}

async function redirectorUrl(api) {
  await api.ext?.ensureLoggedIn?.();
  let id = 589;
  try {
    const files = await api.ext.nexusGetModFiles(GAME, 385);
    const latest = files.filter(file => file.category_id === 1)
      .sort((a, b) => Number(b.file_id) - Number(a.file_id))[0];
    if (latest) id = latest.file_id;
  } catch { /* The known v4 file also works with older Vortex builds. */ }
  return 'nxm://watchdogs2/mods/385/files/' + id;
}

function download(api, url, name) {
  const t = translate(api);
  return new Promise((resolve, reject) => {
    const done = (err, id) => err || !id ? reject(err || new Error(t('No download ID'))) : resolve(id);
    if (!api.events.emit('start-download', [url], { game: GAME, name }, undefined, done,
      undefined, { allowInstall: false })) reject(new Error(t('Downloads unavailable')));
  });
}

async function enableDependency(api, { selectors, actions }, profileId, manager) {
  const t = translate(api);
  const state = api.getState();
  const checkProfile = () => {
    const profile = selectors.activeProfile(api.getState());
    if (profile?.id !== profileId || profile.gameId !== GAME) throw new Error(t('Active profile changed. Deploy again.'));
  };
  checkProfile();
  const name = manager ? 'Disrupt Manager' : 'WD2 Redirector';
  const matches = data => manager
    ? data?.type === 'watchdogs2-loader' || /^DisruptManager\.[\d.]+\.zip$/i.test(data?.localPath)
    : data?.type === 'watchdogs2-redirector' || Number(data?.attributes?.modId ?? data?.modInfo?.nexus?.ids?.modId) === 385;
  const archives = Object.entries(state.persistent.downloads?.files || {}).filter(([, data]) =>
    data.state === 'finished' && data.game?.includes(GAME));
  const cached = archives.find(([, data]) => matches(data));
  let id = Object.entries(state.persistent.mods?.[GAME] || {}).find(([, mod]) =>
    mod.state === 'installed' && (matches(mod) || (cached && mod.archiveId === cached[0])))?.[0];
  if (!id) {
    const archive = cached?.[0] || await download(api, manager
      ? RELEASES + '/download/1.1.9311.41691/DisruptManager.1.1.9311.41691.zip'
      : await redirectorUrl(api), name);
    checkProfile();
    id = await new Promise((resolve, reject) => {
      if (!api.events.emit('start-install-download', archive, { allowAutoEnable: false }, (err, modId) =>
        err || !modId ? reject(err || new Error(t('No installed mod ID'))) : resolve(modId))) {
        reject(new Error(t('Installer unavailable')));
      }
    });
  }
  checkProfile();
  await actions.setModsEnabled(api, profileId, [id], true, { allowAutoDeploy: true, installed: true });
}

// Manager rewrites both files in place. Never let that write through a Vortex
// link, overwrite an incomplete pair, or create one half over an existing file.
function patchStatus(gamePath) {
  const base = path.join(gamePath, 'data_win64', 'patch3');
  const files = ['.fat', '.dat'].map(ext => fs.lstatSync(base + ext, { throwIfNoEntry: false }));
  if (!files.some(Boolean)) return 'absent';
  return files.every(file => file?.isFile() && file.nlink === 1) ? 'existing' : 'unsafe';
}

function seedPatch(gamePath) {
  if (patchStatus(gamePath) !== 'absent') return;
  const base = path.join(gamePath, 'data_win64', 'patch3');
  // Empty 32-byte Disrupt index (same format as san_francisco_cache_patch.fat).
  const index = Buffer.alloc(32);
  index.write('5TAF');
  index.writeUInt32LE(11, 4);
  index.writeUInt32LE(0x460601, 8);
  index.fill(0xff, 12, 20);
  fs.writeFileSync(base + '.fat', index, { flag: 'wx' });
  try {
    fs.writeFileSync(base + '.dat', Buffer.alloc(0), { flag: 'wx' });
  } catch (err) {
    fs.unlinkSync(base + '.fat');
    throw err;
  }
}

function createDeploymentHandler(api, vortex, hooks) {
  const t = translate(api);
  const { util, selectors } = vortex;
  const pending = new Set();
  let revision = 0;
  return async (profileId, deployment) => {
    const state = api.getState();
    const profile = selectors.activeProfile(state);
    if (profile?.gameId !== GAME || profile.id !== profileId) return;
    const game = selectors.discoveryByGame(state, GAME)?.path;
    if (!game) return;
    const current = ++revision;
    const action = (title, task) => ({ title: t(title), action: async dismiss => {
      if (pending.has(task)) return;
      pending.add(task);
      try {
        if (current !== revision || selectors.activeProfile(api.getState())?.id !== profileId
          || selectors.discoveryByGame(api.getState(), GAME)?.path !== game) throw new Error(t('Deploy this profile again.'));
        await task();
        dismiss?.();
      } catch (err) {
        if (!(err instanceof util.UserCanceled)) api.showErrorNotification(translate(api)(title), err, { allowReport: false });
      } finally { pending.delete(task); }
    } });
    const install = manager => [
      action('Install and enable', () => enableDependency(api, vortex, profileId, manager)),
      action('Download page', () => util.opn(manager ? RELEASES : REDIRECTOR + '?tab=files')),
    ];
    const deployed = hooks.deployedPaths(deployment);
    await hooks.checkDeployment({ profileId, deployment, api, redirectorActions: install(false) });

    const script = 'watchdogs2-scripthook';
    if (deployed.some(file => /^bin\/scripthook\/data\/.*\.lua$/i.test(file))
      && !fs.existsSync(path.join(game, 'bin/ScriptHook/core.dll'))) {
      api.sendNotification({ id: script, type: 'warning', message: t('These Lua scripts require Nomad ScriptHook.'),
        actions: [action('Get installer', () => util.opn(SCRIPT_INSTALLER))] });
    } else api.dismissNotification(script);

    const id = 'watchdogs2-packages';
    if (deployed.some(file => /^Disrupt_Manager\/Watch Dogs 2\/.+\/info\.xml$/i.test(file))) {
      api.sendNotification({ id, type: 'warning',
        message: t('Reinstall older Disrupt Manager packages in Vortex to convert loose info.xml folders into ZIPs.') });
      return;
    }
    if (!deployed.some(file => /^Disrupt_Manager\/Watch Dogs 2\/[^/]+\.zip$/i.test(file))) {
      api.dismissNotification(id);
      return;
    }
    const blocked = () => deployed.some(file => /^data_win64\/[^/]+\.(dat|fat)$/i.test(file))
      || patchStatus(game) === 'unsafe';
    if (blocked()) {
      api.sendNotification({ id, type: 'warning', title: t('Disrupt Manager cannot safely rebuild patch3'),
        message: t('Disable patch archives and redeploy. Check for linked or incomplete patch3 files before running Disrupt Manager.') });
      return;
    }
    const exe = path.join(game, MANAGER);
    if (!fs.existsSync(exe)) {
      api.sendNotification({ id, type: 'warning', message: t('These ZIP packages require Disrupt Manager.'),
        actions: install(true) });
      return;
    }
    api.sendNotification({ id, type: 'info', title: t('Apply packages in Disrupt Manager'),
      message: t('Select Watch Dogs 2 and its game folder. Applying packages rebuilds patch3.'),
      actions: [action('Run Disrupt Manager', async () => {
        if (blocked()) throw new Error(t('Check patch3 links and redeploy before continuing.'));
        if (patchStatus(game) === 'existing') {
          const result = await api.showDialog('question', t('Existing patch3 archive'), {
            text: t('Disrupt Manager can overwrite your current patch3. Back up any manual changes first.'),
          }, [{ label: t('Cancel') }, { label: t('Continue') }]);
          if (result.action !== t('Continue')) throw new util.UserCanceled();
        }
        if (current !== revision || blocked() || selectors.activeProfile(api.getState())?.id !== profileId) {
          throw new Error(t('Deployment changed. Deploy again before running Disrupt Manager.'));
        }
        seedPatch(game);
        await api.runExecutable(exe, [], { cwd: path.dirname(exe), suggestDeploy: false });
      })] });
  };
}

module.exports = { createDeploymentHandler, installerOptions, registerShortcuts };
