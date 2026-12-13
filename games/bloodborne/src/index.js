'use strict';
const path = require('path');
const id = 'bloodborne';
function overlay(gamePath) {
  return path.join(path.resolve(gamePath) + '-mods', 'dvdroot_ps4');
}
function init(context) {
  require('./localization').register(context);
  const t = (key, replace) => context.api.translate(key, { ns: context.api.NAMESPACE, replace });
  context.registerGame({
    id, name: 'Bloodborne', logo: 'gameart.png',
    executable: () => 'eboot.bin',
    requiredFiles: ['eboot.bin', 'dvdroot_ps4'],
    queryPath: async () => {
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
    },
    queryModPath: gamePath => {
      if (!gamePath) return undefined;
      // The Windows launcher mounts a sibling overlay before the base data.
      return overlay(gamePath);
    },
    setup: async discovery => {
      await require('vortex-api').fs.ensureDirWritableAsync(
        overlay(discovery.path));
    },
    mergeMods: true, requiresCleanup: true, directoryCleaning: 'tag',
    details: { nexusPageId: id, supportsSymlinks: false },
  });
  require('./save-game-manager').registerSaveGamePage(context, require('./save-game-config'));
  const { install } = require('./installer');
  const choose = async groups => {
    const result = await context.api.showDialog('question',t('Select a Bloodborne version'),{
      text:t('These folders replace the same files. Choose one version.'),
      choices:groups.map((label,i) => ({id:String(i),text:label || t('Archive root'),value:i===0}))
    },[{label:t('Cancel')},{label:t('Install')}]);
    if (result.action !== t('Install')) throw new (require('vortex-api').util.UserCanceled)();
    return groups.find((_,i) => result.input[String(i)]);
  };
  context.registerInstaller(id, 25,
    async (files,gameId) => ({supported: gameId === id && !files.some(f => /(^|[\\/])fomod[\\/]ModuleConfig\.xml$/i.test(f))}),
    (files,dir,gameId,progress,choices,unattended) => install(files,unattended ? undefined : choose));
  return true;
}
module.exports = { default: init };
