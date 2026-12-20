'use strict';
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const ton = 'a634f92049ec993b374518cce6a00414a23ebe63a6ad3528a93101d6829f1137';
const sdl = '0d21313c409ca959db6b15c07464ae61bed6c58462988e6008212099484ffdfd';
const probe = 'd48aa37df03c15f2f794c524b50f2fd1e9cd1134df8ed0aee56bb27bd1cd6952';
const shade = '6a8c5eef0e68edc7cbc97d5bb215a765345bf02d945d2fd16d7807f77cc4a5a5';
const digest = (file) => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');

function packages(list, dir, t) {
  const { packageResult } = require('./bbport');
  const hud = list.find((f) => f.name.endsWith('mods/TON Runtime/TON_Runtime.dll'));
  if (hud) {
    const prefix = hud.name.slice(0, -'mods/TON Runtime/TON_Runtime.dll'.length);
    const defaults = list.find((f) => f.name === prefix + 'mods/TON HUD Editor/hud.defaults.ini');
    if (!defaults || digest(path.join(dir, hud.name)) !== ton) throw Error(t('Unsupported TON runtime.'));
    return packageResult(
      [hud, defaults].map((f) => ({
        source: f.source,
        destination: path.join('tools', 'Vortex', 'TON', f.leaf),
      })),
      t,
    );
  }
  const dll = list.find((f) => f.name === 'ReShade64.dll');
  if (dll) {
    const manifest = list.find((f) => f.name === 'ReShade64.json');
    if (
      !manifest ||
      digest(path.join(dir, manifest.name)) !==
        'aa21713718843e531da396e2bfc80772c9cb3c369d6c30b836be6b0ae812d503' ||
      digest(path.join(dir, dll.name)) !== shade
    )
      throw Error(t('Unsupported Vulkan runtime.'));
    const json = JSON.parse(fs.readFileSync(path.join(dir, manifest.name), 'utf8'));
    if (
      json.layer?.name !== 'VK_LAYER_reshade' ||
      json.layer.library_path !== '.\\ReShade64.dll' ||
      json.layers ||
      json.layer.component_layers
    )
      throw Error(t('Unsupported Vulkan runtime.'));
    return packageResult(
      [dll, manifest]
        .map((f) => ({
          source: f.source,
          destination: path.join('tools', 'Vortex', 'ReShade', f.leaf),
        }))
        .concat(require('./presets').collect(list, dir, t)),
      t,
    );
  }
}

// The stock launcher reads BB_PROBE from its environment. Keep the port's
// original SDL, Python scripts and game files untouched.
async function prepare(base, current, t) {
  const env = { ...current };
  require('./rebind').prepare(base, env, t);
  const tools = path.join(base, 'tools', 'Vortex');
  const bin = path.join(base, 'bin');
  const hud = path.join(tools, 'TON', 'TON_Runtime.dll');
  const layer = path.join(tools, 'ReShade', 'ReShade64.dll');
  if (fs.existsSync(hud)) {
    if (
      env.BB_PROBE ||
      digest(hud) !== ton ||
      digest(path.join(bin, 'SDL3.dll')) !== sdl ||
      digest(path.join(bin, 'bb-probe.exe')) !== probe
    )
      throw Error(t('Unsupported TON runtime.'));
    const profile = path.join(base, 'mods.json');
    const disabled = fs.existsSync(profile)
      ? JSON.parse(fs.readFileSync(profile, 'utf8')).disabled || []
      : [];
    const other = 'Immersive HUD With Enemy HP';
    if (fs.existsSync(path.join(base, 'mods', other, 'dvdroot_ps4')) && !disabled.includes(other))
      throw Error(t('Disable Immersive HUD With Enemy HP before using TON.'));
    const folder = path.join(base, 'user', 'Vortex', 'TON');
    await fs.promises.mkdir(folder, { recursive: true });
    const config = path.join(folder, 'hud.ini');
    if (!fs.existsSync(config))
      await fs.promises.copyFile(
        path.join(path.dirname(hud), 'hud.defaults.ini'),
        config,
        fs.constants.COPYFILE_EXCL,
      );
    const target = path.join(folder, 'runtime');
    await fs.promises.mkdir(target, { recursive: true });
    for (const entry of await fs.promises.readdir(bin, { withFileTypes: true })) {
      if (!entry.isFile() || !/\.(dll|exe)$/i.test(entry.name)) continue;
      const name = entry.name.toLowerCase() === 'sdl3.dll' ? 'SDL3_native.dll' : entry.name;
      await fs.promises.copyFile(path.join(bin, entry.name), path.join(target, name));
    }
    await fs.promises.copyFile(hud, path.join(target, 'SDL3.dll'));
    env.BB_PROBE = path.join(target, 'bb-probe.exe');
    env.BB_HUD_CONFIG = config;
    env.BB_SHOULDER_CAMERA = '0';
  }
  if (fs.existsSync(layer)) {
    const manifest = path.join(path.dirname(layer), 'ReShade64.json');
    if (
      digest(layer) !== shade ||
      digest(manifest) !== 'aa21713718843e531da396e2bfc80772c9cb3c369d6c30b836be6b0ae812d503'
    )
      throw Error(t('Unsupported Vulkan runtime.'));
    env.VK_ADD_IMPLICIT_LAYER_PATH = [
      path.dirname(layer),
      env.VK_ADD_IMPLICIT_LAYER_PATH || process.env.VK_ADD_IMPLICIT_LAYER_PATH,
    ]
      .filter(Boolean)
      .join(path.delimiter);
    const preset = path.join(bin, 'BloodborneEnhanced_Realistic.ini');
    const settings = path.join(env.BB_PROBE ? path.dirname(env.BB_PROBE) : bin, 'ReShade.ini');
    if (fs.existsSync(preset) && !fs.existsSync(settings)) {
      const shaders = path.join(bin, 'reshade-shaders', 'Shaders');
      await fs.promises.writeFile(
        settings,
        '[GENERAL]\r\nEffectSearchPaths=' + shaders + '\r\nPresetPath=' + preset + '\r\n',
        { flag: 'wx' },
      );
    }
  }
  return env;
}
function register(context, root, t) {
  // This Vortex build snapshots the spawn environment before start hooks.
  // Tool variables see the final spawn object. Keep overrides per launch.
  const overrides = Symbol('bloodborne-runtime');
  context.registerToolVariables(({ options }) => {
    if (options?.[overrides] && options.env) Object.assign(options.env, options[overrides]);
    return {};
  });
  context.registerStartHook(145, 'bloodborne-runtime', async (input) => {
    if (!root()) return input;
    const base = path.resolve(root(), '../bbport-windows');
    const executable = path.resolve(input.executable).toLowerCase();
    const merger = path.join(base, 'tools', 'Vortex', 'BloodborneModMerger', 'BloodborneModMerger.exe');
    if (
      executable === merger.toLowerCase() &&
      !input.args.length &&
      path.resolve(input.options?.cwd || path.dirname(merger)).toLowerCase() ===
        path.dirname(merger).toLowerCase()
    ) {
      // The .NET tool sets Console.Title and needs a real console.
      return {
        ...input,
        executable: path.join(process.env.SystemRoot, 'System32', 'cmd.exe'),
        args: ['/d', '/c', 'start', '/wait', '.\\BloodborneModMerger.exe'],
        options: { ...input.options, shell: false },
      };
    }
    if (executable !== path.join(base, 'Play Bloodborne.exe').toLowerCase()) return input;
    const env = await prepare(base, input.options?.env, t);
    const changed = Object.fromEntries(Object.entries(env).filter(([k, v]) => v !== input.options?.env?.[k]));
    return { ...input, options: { ...input.options, env, [overrides]: changed } };
  });
}
module.exports = { packages, prepare, register };
