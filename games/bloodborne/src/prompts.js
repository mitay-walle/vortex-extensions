'use strict';
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { merge } = require('./textures');
const generated = 'zz Vortex - Menu Textures';
const common = path.join('menu', 'common.tpf.dcx');
const bundled = new Set(['Keyboard Prompts (PCBButtons)', 'Xbox 360 Prompts (Elden Ring)']);
const hash = data => crypto.createHash('sha256').update(data).digest('hex');

// BBPort loads the bundled prompt folder after game-mods. A separate named
// output preserves the launcher files and lets users disable it in Load Order.
function sync(game, deployed) {
  const base = path.resolve(game, '../bbport-windows');
  const mods = path.join(base, 'mods'), folder = path.join(mods, generated);
  // With an explicit dvdroot_ps4 the launcher skips our ownership marker.
  const data = path.join(folder, 'dvdroot_ps4');
  const marker = path.join(folder, '.vortex-menu.sha256'), output = path.join(data, common);
  for (const file of [mods, folder, data, path.dirname(output), marker, output]) {
    if (fs.existsSync(file) && fs.lstatSync(file).isSymbolicLink()) throw Error(file);
  }
  const exists = fs.existsSync(folder);
  if (exists && (!fs.existsSync(marker) || !fs.existsSync(output) ||
      fs.readFileSync(marker, 'utf8') !== hash(fs.readFileSync(output)) ||
      fs.readdirSync(folder).length !== 2 || fs.readdirSync(data).length !== 1 ||
      fs.readdirSync(path.dirname(output)).length !== 1))
    throw Error(folder);
  function remove() {
    if (!exists) return;
    fs.unlinkSync(output);
    fs.unlinkSync(marker);
    fs.rmdirSync(path.dirname(output));
    fs.rmdirSync(data);
    fs.rmdirSync(folder);
  }
  if (!deployed) return remove();
  const current = require('./order').load(base);
  const inputs = current.items.filter(item => item.enabled && item.id !== generated &&
    [common, path.join('dvdroot_ps4', common), path.join('app0', 'dvdroot_ps4', common)]
      .some(rel => fs.existsSync(path.join(mods, item.id, rel))));
  if (!inputs.length) return remove();
  if (inputs.some(item => !bundled.has(item.id))) {
    remove();
    throw Error('A custom named menu mod is active');
  }
  const source = path.join(game + '-mods', 'dvdroot_ps4', common);
  const prompts = path.join(mods, inputs.at(-1).id, common);
  let result;
  try {
    result = merge(fs.readFileSync(path.join(game, 'dvdroot_ps4', common)),
      fs.readFileSync(prompts), fs.readFileSync(source));
  } catch (e) {
    remove();
    throw e;
  }
  const digest = hash(result.file);
  if (exists && fs.readFileSync(marker, 'utf8') === digest) return result.count;
  const tmp = fs.mkdtempSync(path.join(base, '.vortex-menu-'));
  try {
    fs.mkdirSync(path.join(tmp, 'dvdroot_ps4', 'menu'), { recursive: true });
    fs.writeFileSync(path.join(tmp, 'dvdroot_ps4', common), result.file, { flag: 'wx' });
    fs.writeFileSync(path.join(tmp, path.basename(marker)), digest, { flag: 'wx' });
    remove();
    fs.renameSync(tmp, folder);
  } finally {
    if (fs.existsSync(tmp)) fs.rmSync(tmp, { recursive: true, force: true });
  }
  return result.count;
}

function register(context, root, t) {
  const { selectors, log } = require('vortex-api');
  const api = context.api;
  const refresh = (deployed) => {
    try {
      const count = sync(root(), deployed);
      if (count) log('info', 'Bloodborne prompt textures', { count });
      api.dismissNotification?.('bloodborne-prompts');
    } catch (e) {
      log('warn', 'Bloodborne prompt merge skipped', { error: e.message });
      api.sendNotification({
        id: 'bloodborne-prompts', type: 'warning',
        message: t('Check menu texture overrides in BBPort Load Order. The generated prompt merge could not be updated.'),
      });
    }
  };
  context.once(() => {
    api.onAsync('did-deploy', async (id, deployment) => {
      const profile = selectors.activeProfile(api.getState());
      if (profile?.gameId !== 'bloodborne' || profile.id !== id || !root()) return;
      refresh(deployment['']?.some(f => path.normalize(f.relPath).toLowerCase() === common) ?? false);
    });
    api.onAsync('did-purge', async id => {
      if (api.getState().persistent.profiles[id]?.gameId === 'bloodborne' && root()) refresh(false);
    });
  });
}
module.exports = { sync, register, generated };
