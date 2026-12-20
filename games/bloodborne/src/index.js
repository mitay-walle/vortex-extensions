'use strict';
const path = require('path');
const id = 'bloodborne';
function overlay(gamePath) {
  return path.join(path.resolve(gamePath) + '-mods', 'dvdroot_ps4');
}
async function configuredGame() {
  if (!process.env.APPDATA) return undefined;
  try {
    const settings = path.join(process.env.APPDATA, 'bbport-launcher', 'settings.json');
    const text = await require('fs').promises.readFile(settings, 'utf8');
    const { game_dir } = JSON.parse(text.replace(/^\uFEFF/, ''));
    return typeof game_dir === 'string' && path.isAbsolute(game_dir) ? game_dir : undefined;
  } catch {
    // First run or invalid settings. Vortex can still locate the data manually.
    return undefined;
  }
}
function init(context) {
  require('./localization').register(context);
  const t = (key, replace) => context.api.translate(key, { ns: context.api.NAMESPACE, replace });
  require('./params').register(context, t);
  require('./messages').register(context, t);
  require('./effects').register(context, t);
  require('./events').register(context, t);
  require('./binder').register(context, t);
  require('./textures').register(context, t);
  context.registerGame({
    id,
    name: 'Bloodborne',
    logo: 'gameart.png',
    executable: () => path.join('..', 'bbport-windows', 'Play Bloodborne.exe'),
    supportedTools: [
      ...require('./bbport').register(context, configuredGame, t),
      {
        id: 'bloodborne-settings',
        name: 'Bloodborne',
        executable: () => 'Bloodborne.exe',
        requiredFiles: ['Bloodborne.exe'],
        queryPath: async () => {
          const game = await configuredGame();
          if (!game) return '';
          const folder = path.resolve(game, '../bbport-windows');
          return require('fs').existsSync(path.join(folder, 'Bloodborne.exe')) ? folder : '';
        },
      },
    ],
    requiredFiles: ['eboot.bin', 'dvdroot_ps4'],
    queryPath: configuredGame,
    queryModPath: (gamePath) => {
      if (!gamePath) return undefined;
      // The Windows launcher mounts a sibling overlay before the base data.
      return overlay(gamePath);
    },
    setup: async (discovery) => {
      await require('vortex-api').fs.ensureDirWritableAsync(overlay(discovery.path));
    },
    mergeMods: true,
    requiresCleanup: true,
    directoryCleaning: 'tag',
    details: { nexusPageId: id, supportsSymlinks: false },
  });
  require('./save-game-manager').registerSaveGamePage(
    context,
    require('./save-game-config')(
      () => require('vortex-api').selectors.discoveryByGame(context.api.getState(), id)?.path,
      t,
    ),
  );
  context.registerAction(
    'mod-icons',
    410,
    'open-ext',
    {},
    'Open Bloodborne log',
    async () => {
      const { selectors, util } = require('vortex-api');
      const api = context.api;
      const game = selectors.discoveryByGame(api.getState(), id);
      if (!game?.path) return;
      const log = path.resolve(game.path, '../bbport-windows/user/last_run.log');
      try {
        await require('fs').promises.access(log);
        await util.opn(log);
      } catch {
        api.sendNotification({ type: 'info', message: t('No readable game log at {{path}}', { path: log }) });
      }
    },
    () => require('vortex-api').selectors.activeGameId(context.api.getState()) === id,
  );
  const { install } = require('./installer');
  const choose = async (groups, source, equipment) => {
    const result = await context.api.showDialog(
      'question',
      t('Select a Bloodborne version'),
      {
        text: equipment ? t('Choose the armour set to replace. Both body types in the selected folder are kept.') : source
          ? t('Choose a game folder for {{path}}.', { path: source })
          : t('These folders replace the same files. Choose one version.'),
        choices: groups.map((label, i) => ({
          id: String(i),
          text: label || t('Archive root'),
          value: i === 0,
        })),
      },
      [{ label: t('Cancel') }, { label: t('Install') }],
    );
    if (result.action !== t('Install')) throw new (require('vortex-api').util.UserCanceled)();
    return groups.find((_, i) => result.input[String(i)]);
  };
  require('./variant-dialog').register(context, choose, t);
  context.registerInstaller(
    id,
    25,
    async (files, gameId) => ({
      supported: gameId === id && !files.some((f) => /(^|[\\/])fomod[\\/]ModuleConfig\.xml$/i.test(f)),
    }),
    (files, dir, gameId, progress, choices, unattended) =>
      install(
        files,
        unattended ? undefined : choose,
        t,
        dir,
        unattended
          ? undefined
          : async () => {
              const game = require('vortex-api').selectors.discoveryByGame(context.api.getState(), id)?.path;
              const fs = require('fs');
              const compatible =
                game &&
                fs.existsSync(path.resolve(game, '../bbport-windows/scripts/native_mods.py')) &&
                fs
                  .readFileSync(path.resolve(game, '../bbport-windows/run.py'), 'utf8')
                  .includes('native_mods');
              if (!compatible) return false;
              const answer = await context.api.showDialog(
                'question',
                t('BBPort launcher modules'),
                {
                  text: t(
                    'Python and DLL modules can execute code. Install only trusted files for your launcher. The launcher itself will stay unchanged.',
                  ),
                },
                [{ label: t('Cancel') }, { label: t('Install') }],
              );
              if (answer.action !== t('Install')) throw new (require('vortex-api').util.UserCanceled)();
              return true;
            },
        require('vortex-api').selectors.discoveryByGame(context.api.getState(), id)?.path,
      ),
  );
  return true;
}
module.exports = { default: init };
