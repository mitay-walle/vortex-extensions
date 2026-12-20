'use strict';
const fs = require('fs');
const path = require('path');
const type = 'bloodborne-bbport';
const tools = [
  [
    'randomizer',
    'Bloodborne Standalone Randomizer',
    'BloodborneStandaloneRandomizer',
    'BloodborneRandomizerGUI.exe',
  ],
  ['rebind', 'BBPort Rebind', 'BBPort_Rebind', 'Open Controller Remapper.bat'],
  ['bbtools', 'BB Tools', 'BBTools', 'BBTools.exe'],
  ['witchybnd', 'WitchyBND', 'WitchyBND', 'WitchyBND.exe'],
  ['merger', 'Bloodborne Mod Merger', 'BloodborneModMerger', 'BloodborneModMerger.exe'],
  ['chalices', 'BB Chalices Reborn', 'BBChalices', 'BB.Chalices.App.exe'],
];
const port = (game) => path.resolve(game, '../bbport-windows');
const slash = (file) => file.replace(/\\/g, '/');
const toolFolder = (folder) => (folder === 'BBPort_Rebind' ? folder : path.join('tools', 'Vortex', folder));
function entries(files, t) {
  return files
    .filter((f) => !/[\\/]$/.test(f))
    .map((source) => {
      const name = slash(source);
      if (
        name
          .split('/')
          .some(
            (s) =>
              !s || /[:<>|"*?\x00-\x1f]|[. ]$/.test(s) || /^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i.test(s),
          )
      )
        throw Error(t('Unsafe path {{path}}', { path: source }));
      return { source, name, leaf: path.posix.basename(name) };
    });
}
function packageResult(copies, t) {
  const keys = new Set();
  const instructions = copies.map(({ source, destination }) => {
    const key = destination.toLowerCase();
    if (keys.has(key)) throw Error(t('Duplicate file {{path}}', { path: destination }));
    keys.add(key);
    return { type: 'copy', source, destination };
  });
  instructions.push({ type: 'setmodtype', value: type });
  return { instructions };
}
function toolPackage(list, t) {
  const ini = list.filter((f) => f.leaf.toLowerCase() === 'controller-remap.ini');
  if (ini.length) {
    if (ini.length > 1) throw Error(t('Duplicate file {{path}}', { path: ini[0].leaf }));
    const root = ini[0].name.slice(0, -ini[0].leaf.length);
    const copies = [{ source: ini[0].source, destination: path.join('BBPort_Rebind', 'controller-remap.ini') }];
    // Keep only the offline editor and config. The bundled 1.6 game runtime
    // has its own keyboard bindings and cannot be combined with newer ports.
    for (const file of ['Open Controller Remapper.bat', 'runtime/BBPort_Controller_Remapper.html', 'LICENSE']) {
      const entry = list.find((f) => f.name === root + file);
      if (entry) copies.push({ source: entry.source, destination: path.join('BBPort_Rebind', file) });
    }
    return packageResult(copies, t);
  }
  for (const [, , folder, exe] of tools) {
    const matches = list.filter((f) => f.leaf.toLowerCase() === exe.toLowerCase());
    if (!matches.length) continue;
    if (matches.length !== 1) throw Error(t('Duplicate file {{path}}', { path: exe }));
    const prefix = matches[0].name.slice(0, -exe.length);
    return packageResult(
      list
        .filter((f) => f.name.startsWith(prefix))
        .map((f) => ({
          source: f.source,
          destination: path.join(toolFolder(folder), f.name.slice(prefix.length)),
        })),
      t,
    );
  }
}
function patchFiles(list, dir, t) {
  const rows = [];
  for (const f of list) {
    if (
      !/\.xml$/i.test(f.leaf) ||
      /(^|\/)(backup[s]?|original[s]?|vanilla|__MACOSX|bbhost|shadps4)(\/|$)/i.test(f.name)
    )
      continue;
    const file = path.join(dir, f.name);
    if (fs.statSync(file).size > 8 * 1024 * 1024)
      throw Error(t('Unsupported patch {{path}}', { path: f.name }));
    const xml = fs.readFileSync(file, 'utf8').replace(/<!--[\s\S]*?-->/g, '');
    if (!/<Patch\b/.test(xml)) continue;
    const name = /<\/Patch>/.test(xml) && require('./patches').destination(f.leaf, xml);
    if (!name) throw Error(t('Unsupported patch {{path}}', { path: f.name }));
    rows.push({ source: f.source, destination: path.join('patches', name) });
  }
  return rows;
}
function register(context, configuredGame, t) {
  const { selectors, actions } = require('vortex-api');
  const api = context.api;
  const root = () => selectors.discoveryByGame(api.getState(), 'bloodborne')?.path;
  require('./runtime').register(context, root, t);
  require('./order').register(context, root, t);
  require('./prompts').register(context, root, t);
  require('./presets').register(context, root, t);
  context.registerModType(
    type,
    65,
    (game) => game === 'bloodborne' && !!root(),
    () => port(root()),
    async () => false,
    {
      get name() {
        return t('BBPort files');
      },
    },
  );
  const supported = tools.map(([key, name, folder, exe]) => ({
    id: 'bloodborne-' + key,
    name,
    executable: () => exe,
    requiredFiles: [exe],
    queryPath: async () => {
      const game = await configuredGame();
      if (!game) return '';
      const dir = path.join(port(game), toolFolder(folder));
      return fs.existsSync(path.join(dir, exe)) ? dir : '';
    },
  }));
  // Vortex keeps the previous hidden flag when it rediscovers a tool.
  // Only restore visibility when deployment actually brought the file back.
  const missing = new Set();
  const toolFile = (index) => path.join(port(root()), toolFolder(tools[index][2]), tools[index][3]);
  context.once(() =>
    api.onAsync('will-deploy', async (profileId) => {
      const profile = selectors.activeProfile(api.getState());
      if (profile?.gameId !== 'bloodborne' || profile.id !== profileId || !root()) return;
      missing.clear();
      for (const [index, tool] of supported.entries()) {
        if (!fs.existsSync(toolFile(index))) missing.add(tool.id);
      }
    }),
  );
  context.once(() =>
    api.onAsync('did-deploy', async (profileId) => {
      const state = api.getState();
      const profile = selectors.activeProfile(state);
      if (profile?.gameId !== 'bloodborne' || profile.id !== profileId || !root()) return;
      for (const [index, tool] of supported.entries()) {
        const file = toolFile(index);
        const prev = selectors.discoveryByGame(state, 'bloodborne')?.tools?.[tool.id];
        if (prev?.custom) continue;
        if (fs.existsSync(file)) {
          api.store.dispatch(
            actions.addDiscoveredTool(
              'bloodborne',
              tool.id,
              {
                id: tool.id,
                name: tool.name,
                path: file,
                workingDirectory: path.dirname(file),
                parameters: [],
                hidden: false,
                custom: false,
              },
              false,
            ),
          );
          if (prev?.hidden && missing.delete(tool.id)) {
            api.store.dispatch(actions.setToolVisible('bloodborne', tool.id, true));
          }
        } else if (prev?.path === file && actions.setToolVisible) {
          api.store.dispatch(actions.setToolVisible('bloodborne', tool.id, false));
        }
      }
    }),
  );
  return supported;
}
module.exports = { entries, toolPackage, patchFiles, packageResult, register };
