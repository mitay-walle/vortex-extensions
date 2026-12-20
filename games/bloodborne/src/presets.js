'use strict';
const fs = require('fs');
const path = require('path');

function collect(list, dir, t) {
  const copies = [];
  if (!dir) return copies;
  for (const { source, name, leaf } of list) {
    const shader = name.match(
      /(?:^|\/)reshade-shaders\/((Shaders|Textures)\/.+\.(fx|fxh|png|jpg|dds|bmp))$/i,
    );
    if (shader) copies.push({ source, destination: path.join('bin', 'reshade-shaders', shader[1]) });
    if (!/\.ini$/i.test(leaf)) continue;
    const file = path.join(dir, name);
    if (fs.statSync(file).size > 2097152) continue;
    const text = fs.readFileSync(file, 'utf8');
    if (/^bbport\.ini$/i.test(leaf)) {
      copies.push({ source, destination: path.join('tools', 'Vortex', 'Presets', 'bbport.ini') });
    } else if (!/^ReShade\.ini$/i.test(leaf) && /^Techniques\s*=/im.test(text)) {
      copies.push({ source, destination: path.join('bin', leaf) });
    }
  }
  return copies;
}

function apply(current, preset) {
  return require('./ini').bake(current, new Map(), [preset]).text;
}

function replace(file, original, updated, backupEnabled = true) {
  const tmp = file + '.' + require('crypto').randomUUID() + '.tmp';
  if (original !== undefined && backupEnabled) {
    const backup = file + '.vortex.bak';
    if (!fs.existsSync(backup)) fs.copyFileSync(file, backup, fs.constants.COPYFILE_EXCL);
  }
  fs.writeFileSync(tmp, updated, { flag: 'wx' });
  try {
    if ((fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : undefined) !== original) throw Error(file);
    fs.renameSync(tmp, file);
  } finally {
    if (fs.existsSync(tmp)) fs.unlinkSync(tmp);
  }
}

function register(context, root, t) {
  require('./ini').register(context, root, t, replace);
  const api = context.api;
  const { selectors, util } = require('vortex-api');
  const visible = () => selectors.activeGameId(api.getState()) === 'bloodborne' && !!root();
  context.registerAction(
    'mod-icons',
    411,
    'settings',
    {},
    'BBPort settings',
    async () => {
      const base = path.resolve(root(), '../bbport-windows');
      const file = path.join(base, 'bbport.ini');
      const presets = path.join(base, 'tools', 'Vortex', 'Presets');
      const choices = (fs.existsSync(presets) ? fs.readdirSync(presets) : []).filter((n) =>
        /^bbport-[0-9a-f]{12}\.ini$/i.test(n),
      );
      const open = t('Open configuration'),
        applyPreset = t('Apply preset'),
        shade = t('ReShade');
      const result = await api.showDialog(
        'question',
        t('BBPort settings'),
        {
          text: t(
            'Enabled BBPort presets merge on deployment. Only existing settings change. Later mods win conflicts. Disable and deploy to restore your settings. Select legacy variants manually.',
          ),
          choices: choices.map((text, i) => ({ text, id: String(i), value: i === 0 })),
        },
        [
          { label: t('Cancel') },
          { label: open },
          { label: shade },
          ...(choices.length ? [{ label: applyPreset }] : []),
        ],
      );
      if (result.action === open) return util.opn(file);
      if (result.action === shade) return util.opn('https://reshade.me/');
      if (result.action !== applyPreset) return;
      const chosen = choices.find((_, i) => result.input[String(i)]);
      if (!chosen) return;
      const current = fs.readFileSync(file, 'utf8');
      const next = apply(current, fs.readFileSync(path.join(presets, chosen), 'utf8'));
      if (next !== current) replace(file, current, next);
    },
    visible,
  );
}
module.exports = { collect, apply, register, replace };
