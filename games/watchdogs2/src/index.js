'use strict';

const vortex = require('vortex-api');
const { fs, selectors, util } = vortex;
const { installerOptions, registerShortcuts, createDeploymentHandler } = require('./integration.js');
const hooks = require('./hooks.js');
const { registerSaveGamePage } = require('./save-game-manager.js');

const saveGameConfig = require('./save-game-config.js');
const path = require('node:path');

const GAME_ID = 'watchdogs2';
const EXECUTABLE = 'bin/WatchDogs2.exe';
const DOCUMENTATION = ['read?([-_ ])me', 'change?([-_ ])log', 'license'].flatMap(stem =>
  [path.join('**', stem), path.join('**', stem + '*.{txt,md,rtf,pdf,html,htm}')]);

function init(context) {
  const api = context.api;
  require('./localization').register(context);
  context.registerGame({
    id: GAME_ID,
    name: 'Watch Dogs 2',
    executable: () => EXECUTABLE,
    requiredFiles: [EXECUTABLE],
    // Match the offline shortcut even when Vortex knows the game's store.
    parameters: ['-eac_launcher'],
    requiresLauncher: async () => undefined,
    queryArgs: {
      steam: [{ id: '447040', prefer: 0 }],
      epic: [{ id: 'Angelonia' }],
      registry: [{ id: 'HKEY_LOCAL_MACHINE:SOFTWARE\\WOW6432Node\\Ubisoft\\Launcher\\Installs\\2688:InstallDir' }],
    },
    queryPath: () => util.GameStoreHelper.findByAppId(['447040', 'Angelonia']),
    queryModPath: () => '.',
    supportedTools: [{
      id: 'watchdogs2-customlaunch',
      name: 'Watch Dogs 2 (offline)',
      executable: () => EXECUTABLE,
      requiredFiles: [EXECUTABLE],
      relative: true,
      parameters: ['-eac_launcher'],
      exclusive: true,
      detach: true,
    }, {
      id: 'disrupt-manager',
      name: 'Disrupt Manager',
      executable: () => 'Disrupt_Manager/DisruptManager.exe',
      requiredFiles: ['Disrupt_Manager/DisruptManager.exe'],
      relative: true,
    }],
    logo: 'gameart.png',
    mergeMods: true,
    requiresCleanup: true,
    directoryCleaning: 'tag',
    environment: { SteamAPPId: '447040' },
    details: {
      steamAppId: 447040, epicAppId: 'Angelonia', uPlayAppId: '2688', nexusPageId: GAME_ID,
      supportsSymlinks: true, ignoreConflicts: DOCUMENTATION, ignoreDeploy: DOCUMENTATION,
    },
    setup: async discovery => fs.ensureDirWritableAsync(`${discovery.path}/data_win64/RedirectorData`),
  });

  // Existing installs from Nexus #2630 have paths relative to their mod type.
  // Never claim new installs here. Our installer emits game-relative paths.
  hooks.legacyTypes.forEach(([suffix, name, folder], index) => {
    context.registerModType(`${GAME_ID}-${suffix}`, 60 + index,
      gameId => gameId === GAME_ID && !!selectors.discoveryByGame(api.getState(), GAME_ID)?.path,
      () => path.join(selectors.discoveryByGame(api.getState(), GAME_ID).path, folder),
      async () => false, { get name() { return api.translate(name, { ns: api.NAMESPACE }); } });
  });

  context.registerInstaller(
    GAME_ID,
    25,
    async (files, gameId) => ({
      supported: gameId === GAME_ID
        && !files.some(file => /(?:^|[\\/])fomod[\\/]ModuleConfig\.xml$/i.test(file))
        && files.some(file => !/[\\/]$/.test(file)),
    }),
    (files, destinationPath, gameId, _progress, _choices, unattended) => gameId === GAME_ID
      ? hooks.installWatchDogs2(files, destinationPath, gameId, installerOptions(api, util, unattended))
      : Promise.resolve({ instructions: [] }),
  );

  registerShortcuts(context, vortex, saveGameConfig.adapter);
  registerSaveGamePage(context, saveGameConfig);
  context.once(() => {
    api.onAsync('did-deploy', createDeploymentHandler(api, vortex, hooks));
  });

  return true;
}

module.exports = { default: init };
