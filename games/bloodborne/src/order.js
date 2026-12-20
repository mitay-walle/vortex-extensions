'use strict';
const fs = require('fs');
const path = require('path');
const { replace } = require('./presets');
const dirs = (root) =>
  fs.existsSync(root)
    ? fs
        .readdirSync(root, { withFileTypes: true })
        .filter((e) => e.isDirectory())
        .map((e) => e.name)
    : [];
function valid(root, depth = 0) {
  const names = dirs(root);
  return (
    names.some(
      (n) =>
        /^dvdroot_ps4$/i.test(n) ||
        (/^(app0|CUSA\d{5})$/i.test(n) && fs.existsSync(path.join(root, n, 'dvdroot_ps4'))),
    ) ||
    (names.length > 0 &&
      names.every((n) =>
        /^(action|chr|event|facegen|font|map|menu|movie|msg|mtd|obj|other|param|paramdef|parts|remo|script|sfx|shader|sound)$/i.test(
          n,
        ),
      )) ||
    (names.length === 1 && depth < 3 && valid(path.join(root, names[0]), depth + 1))
  );
}
function read(file, fields) {
  const raw = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : undefined;
  const data = JSON.parse(raw ?? '{}');
  if (!data || typeof data !== 'object' || Array.isArray(data)) throw Error(file);
  for (const key of fields) {
    if (data[key] === undefined) data[key] = [];
    if (!Array.isArray(data[key]) || data[key].some((n) => typeof n !== 'string')) throw Error(file);
  }
  return { raw, data };
}
function load(base, owners = new Map()) {
  const file = path.join(base, 'mods.json');
  const { raw, data } = read(file, ['order', 'disabled']);
  const root = path.join(base, 'mods');
  const names = dirs(root)
    .filter((n) => valid(path.join(root, n)))
    .sort((a, b) => (a.toLowerCase() < b.toLowerCase() ? -1 : 1));
  const items = [...new Set([...data.order, ...names])]
    .filter((n) => names.includes(n))
    .map((name) => ({
      name,
      id: name,
      enabled: !data.disabled.includes(name),
      modId: owners.get(name),
    }));
  return { file, raw, data, items };
}
function save(current, items, t) {
  const { file, raw, data } = current;
  const ids = new Set(items.map((i) => i.id));
  if (
    items.length !== current.items.length ||
    ids.size !== items.length ||
    current.items.some((i) => !ids.has(i.id))
  )
    throw Error(t('Mods changed. Refresh Load Order.'));
  if (items.every((e, i) => e.id === current.items[i].id && e.enabled === current.items[i].enabled)) return;
  data.order = [...items.map((i) => i.id), ...data.order.filter((n) => !ids.has(n))];
  data.disabled = [
    ...data.disabled.filter((n) => !ids.has(n)),
    ...items.filter((i) => !i.enabled).map((i) => i.id),
  ];
  replace(file, raw, JSON.stringify(data, null, 2) + '\n');
}
function register(context, root, t) {
  const api = context.api;
  const { selectors } = require('vortex-api');
  const base = () => path.resolve(root(), '../bbport-windows');
  const owners = () => {
    const result = new Map(),
      state = api.getState(),
      profile = selectors.activeProfile(state);
    const staging = selectors.installPathForGame(state, 'bloodborne');
    for (const [id, mod] of Object.entries(state.persistent.mods.bloodborne || {})) {
      if (mod.type !== 'bloodborne-bbport' || !profile?.modState?.[id]?.enabled || !mod.installationPath)
        continue;
      for (const folder of dirs(path.join(staging, mod.installationPath, 'mods'))) result.set(folder, id);
    }
    return result;
  };
  context.registerLoadOrder({
    gameId: 'bloodborne',
    toggleableEntries: true,
    get usageInstructions() {
      return t(
        'BBPort loads named mods after game-mods. Lower entries win. This order is shared with the launcher.',
      );
    },
    deserializeLoadOrder: async () => (root() ? load(base(), owners()).items : []),
    serializeLoadOrder: async (items, prev) => {
      const current = load(base());
      if (
        prev?.length &&
        prev.length === current.items.length &&
        prev.some((x, i) => x.id !== current.items[i].id || x.enabled !== current.items[i].enabled)
      )
        throw Error(t('Mods changed. Refresh Load Order.'));
      save(current, items, t);
    },
    validate: async () => undefined,
  });
  context.registerAction(
    'mod-icons',
    412,
    'settings',
    {},
    'XML patches',
    async () => {
      const folder = path.join(base(), 'patches');
      if (!fs.existsSync(folder))
        return api.sendNotification({ type: 'info', message: t('No external XML patches deployed.') });
      const file = path.join(base(), 'patches.json');
      const { raw, data } = read(file, ['enabled', 'disabled']);
      const checkboxes = [];
      for (const name of fs.readdirSync(folder)) {
        if (!/\.xml$/i.test(name) || /^(Bloodborne|bbbridge-live-map)\.xml$/i.test(name)) continue;
        const xml = fs.readFileSync(path.join(folder, name), 'utf8').replace(/<!--[\s\S]*?-->/g, '');
        for (const { label, enabled } of require('./patches').metadata(xml)) {
          const key = name + '/' + label;
          checkboxes.push({
            id: String(checkboxes.length),
            text: key,
            value:
              data.enabled.includes(key) ||
              (!data.disabled.includes(key) && enabled),
          });
        }
      }
      if (!checkboxes.length)
        return api.sendNotification({ type: 'info', message: t('No external XML patches deployed.') });
      const result = await api.showDialog('question', t('XML patches'), { checkboxes }, [
        { label: t('Cancel') },
        { label: t('Apply') },
      ]);
      if (result.action !== t('Apply')) return;
      for (const box of checkboxes) {
        if (typeof result.input[box.id] !== 'boolean' || result.input[box.id] === box.value) continue;
        for (const field of ['enabled', 'disabled']) data[field] = data[field].filter((x) => x !== box.text);
        data[result.input[box.id] ? 'enabled' : 'disabled'].push(box.text);
      }
      replace(file, raw, JSON.stringify(data, null, 2) + '\n');
    },
    () => selectors.activeGameId(api.getState()) === 'bloodborne' && !!root(),
  );
}
module.exports = { load, save, register };
