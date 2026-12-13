'use strict';
const path = require('path');
const fs = require('fs');
const { selectors, util } = require('vortex-api');
const id = 'maxpayne';
const tool = 'Vortex Tools/MPtoolset/MPtoolset.exe';

function init(context) {
  require('./localization').register(context);
  const t = (key, replace) => context.api.translate(key, { ns: context.api.NAMESPACE, replace });
  const { api } = context;
  context.registerGame({
    id, name: 'Max Payne', logo: 'gameart.jpg',
    executable: () => 'MaxPayne.exe', requiredFiles: ['MaxPayne.exe'],
    queryArgs: { steam: [{ id: '12140' }, { id: '210350' }] },
    queryPath: () => util.GameStoreHelper.findByAppId(['12140', '210350']),
    queryModPath: () => '.', mergeMods: true, requiresCleanup: true, directoryCleaning: 'tag',
    details: { nexusPageId: id },
    supportedTools: [{
      id: 'mp1-legacy-toolset', name: 'Max Payne Toolset (legacy)', relative: true,
      executable: () => 'Vortex Tools/MPtoolset/MP2Tools.exe', requiredFiles: ['Vortex Tools/MPtoolset/MP2Tools.exe'],
    }, { id: 'mp1-toolset', name: 'Max Payne Toolset', relative: true,
      executable: () => tool, requiredFiles: [tool] }],
  });
  require('./save-game-manager').registerSaveGamePage(context, require('./save-game-config'));
  async function choose(title, options) {
    const choices = options.map((text, i) => ({ id: 'opt'+i, text: t(text), value: i === 0 }));
    const response = await api.showDialog('question', t(title), { choices },
      [{ label: t('Cancel') }, { label: t('Install') }]);
    const selected = options.find((_, i) => response.input?.['opt'+i]);
    if (response.action !== t('Install') || selected === undefined) throw new util.UserCanceled();
    return selected;
  }
  context.registerInstaller(id, 25,
    async (files, game) => ({ supported: game === id &&
      !files.some(f => /(^|[\\/])fomod[\\/]ModuleConfig\.xml$/i.test(f)) }),
    (files, dir, game, progress, choices, unattended) =>
      require('./installer').install(files, unattended ? undefined : choose));
  context.registerAction('mod-icons', 200, 'open-ext', {}, 'Import Max Payne saves', async () => {
    try {
      const root = selectors.discoveryByGame(api.getState(), id).path;
      const file = await api.selectFile({ title: t('Choose a save from a deployed pack'),
        defaultPath: path.join(root, 'Vortex Saves'), properties: ['openFile'],
        filters: [{ name: t('Max Payne saves'), extensions: ['mps'] }] });
      if (!file || !/\.mps$/i.test(file)) return;
      const dir = path.dirname(file);
      const dest = path.join(util.getVortexPath('documents'), 'Max Payne Savegames');
      const result = await api.showDialog('question', t('Copy saves to Documents?'), {
        text: dir + '\n' + t('Existing saves will be skipped. Imported copies remain after disabling the pack.')
      }, [{ label: t('Cancel') }, { label: t('Selected save') }, { label: t('Whole folder') }]);
      if (![t('Selected save'), t('Whole folder')].includes(result.action)) return;
      const names = result.action === t('Selected save') ? [path.basename(file)] :
        fs.readdirSync(dir).filter(name => /\.mps$/i.test(name));
      fs.mkdirSync(dest, { recursive: true });
      let copied = 0;
      for (const name of names) {
        try {
          fs.copyFileSync(path.join(dir, name), path.join(dest, name), fs.constants.COPYFILE_EXCL);
          copied++;
        } catch (err) { if (err.code !== 'EEXIST') throw err; }
      }
      api.sendNotification({ type: 'info', message: t('{{copied}} saves imported, {{skipped}} skipped.', { copied, skipped: names.length - copied }) });
    } catch (err) {
      if (!(err instanceof util.UserCanceled)) api.showErrorNotification(t('Save import failed'), err, { allowReport: false });
    }
  }, () => selectors.activeGameId(api.getState()) === id);
  return true;
}
module.exports = { default: init };
