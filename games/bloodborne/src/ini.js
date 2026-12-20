'use strict';
const fs = require('fs');
const path = require('path');

// Keep the live file's spelling, spacing, comments, BOM and line endings.
// Never copy paths, commands or unknown options into the launcher's config.
function scan(text, simple) {
  const values = new Map();
  let section = '';
  let offset = 0;
  for (const raw of text.split(/(?<=\n)/)) {
    const line = raw.replace(/[\r\n]+$/, '');
    const header = line.match(/^\s*\[([^\]]+)\]/);
    if (header) section = header[1].trim();
    const m = !header && line.match(/^(\s*([\w.-]+)[ \t]*=[ \t]*)(.*?)([ \t]+[;#].*|[ \t]*)$/);
    if (m && (!simple || (/^[a-z][a-z0-9_]*$/i.test(m[2]) && /^[\w.+-]+$/.test(m[3])))) {
      const key = section.toLowerCase() + '\0' + m[2].toLowerCase();
      values.set(key, { section, name: m[2], value: m[3], at: offset + m[1].length });
    }
    offset += raw.length;
  }
  return values;
}

function render(current, fields, edits) {
  let result = '';
  let last = 0;
  for (const [key, { at, value }] of [...fields].sort((a, b) => a[1].at - b[1].at)) {
    if (!edits.has(key) || edits.get(key) === value) continue;
    result += current.slice(last, at) + edits.get(key);
    last = at + value.length;
  }
  return result + current.slice(last);
}

// Record only keys touched by a mod. A change since our previous write is
// the user's new baseline. A complete preset contributes differences only.
function bake(current, previous, presets) {
  const fields = scan(current, true);
  const base = new Map();
  for (const [key, { value }] of fields) {
    const old = previous.get(key);
    base.set(key, old && old.applied === value && /^[\w.+-]+$/.test(old.base) ? old.base : value);
  }
  const edits = new Map(base);
  const overrides = new Map();
  const conflicts = new Set();
  for (const preset of presets) {
    const rows = scan(preset, true);
    const complete = fields.size > 1 && [...fields.keys()].every((key) => rows.has(key));
    for (const [key, { value }] of rows) {
      if (!base.has(key) || (complete && value === base.get(key))) continue;
      if (overrides.has(key) && edits.get(key) !== value) conflicts.add(key);
      edits.set(key, value);
      overrides.set(key, { base: base.get(key), applied: value });
    }
  }
  return { text: render(current, fields, edits), overrides, conflicts };
}

function sync(base, presets, replace) {
  const file = path.join(base, 'bbport.ini');
  const record = path.join(base, 'user', 'Vortex', 'bbport-keys.json');
  const raw = fs.existsSync(record) ? fs.readFileSync(record, 'utf8') : undefined;
  if ((!raw && !presets.length) || !fs.existsSync(file)) return;
  const current = fs.readFileSync(file, 'utf8');
  if (current.includes('\0') || current.includes('\ufffd')) throw Error(file);
  const result = bake(current, new Map(JSON.parse(raw || '[]')), presets);
  const next = JSON.stringify([...result.overrides]);
  if (next !== raw && result.overrides.size) {
    fs.mkdirSync(path.dirname(record), { recursive: true });
    replace(record, raw, next, false);
  }
  try {
    if (result.text !== current) replace(file, current, result.text);
  } catch (error) {
    if (next !== raw && result.overrides.size) {
      if (raw === undefined) fs.unlinkSync(record);
      else replace(record, next, raw, false);
    }
    throw error;
  }
  if (!result.overrides.size && raw !== undefined) fs.unlinkSync(record);
  return result;
}

function shader(current, preset) {
  const fields = scan(current, false);
  const edits = new Map();
  const additions = new Map();
  for (const [id, row] of scan(preset, false)) {
    if (fields.has(id)) edits.set(id, row.value);
    else {
      const key = row.section.toLowerCase();
      if (!additions.has(key)) additions.set(key, { name: row.section, lines: [] });
      additions.get(key).lines.push(row.name + '=' + row.value);
    }
  }
  const eol = current.includes('\r\n') ? '\r\n' : '\n';
  let section = '';
  let out = '';
  function flush() {
    const group = additions.get(section);
    if (!group) return;
    if (out && !out.endsWith('\n')) out += eol;
    out += group.lines.join(eol) + eol;
    additions.delete(section);
  }
  for (const line of render(current, fields, edits).split(/(?<=\n)/)) {
    const header = line.match(/^\s*\[([^\]]+)\]/);
    if (header) {
      flush();
      section = header[1].trim().toLowerCase();
    }
    out += line;
  }
  flush();
  for (const group of additions.values()) {
    if (out && !out.endsWith('\n')) out += eol;
    out += '[' + group.name + ']' + eol + group.lines.join(eol) + eol;
  }
  return out;
}

function register(context, root, t, replace) {
  const { selectors, log } = require('vortex-api');
  const api = context.api;
  const base = () => path.resolve(root(), '../bbport-windows');
  context.once(() => {
    api.onAsync('bake-settings', async (game, mods) => {
      if (game !== 'bloodborne' || !root()) return;
      const staging = selectors.installPathForGame(api.getState(), game);
      const presets = [];
      for (const mod of mods) {
        if (mod.type !== 'bloodborne-bbport' || !mod.installationPath) continue;
        const dir = path.join(staging, mod.installationPath, 'tools', 'Vortex', 'Presets');
        if (!fs.existsSync(dir)) continue;
        const files = fs.readdirSync(dir).filter((f) => /^bbport(?:-[0-9a-f]{12})?\.ini$/i.test(f));
        // Older packages with alternative presets are selected manually.
        if (files.length === 1) presets.push(fs.readFileSync(path.join(dir, files[0]), 'utf8'));
      }
      const result = sync(base(), presets, replace);
      if (result) log('info', 'Bloodborne INI merge', {
        presets: presets.length, keys: result.overrides.size, conflicts: result.conflicts.size,
      });
      if (result?.conflicts.size) api.sendNotification({
        id: 'bloodborne-ini', type: 'info',
        message: t('BBPort settings overlap ({{count}}). The later mod wins.', { count: result.conflicts.size }),
      });
      else api.dismissNotification?.('bloodborne-ini');
    });
    api.onAsync('did-purge', async (id) => {
      if (api.getState().persistent.profiles[id]?.gameId === 'bloodborne' && root()) sync(base(), [], replace);
    });
  });
  context.registerMerge(
    (game) => game.id === 'bloodborne' ? {
      filter: (file) => /[\\/]bin[\\/](?!ReShade\.ini$)[^\\/]+\.ini$/i.test(file) &&
        /^Techniques\s*=/im.test(fs.readFileSync(file, 'utf8')),
      baseFiles: () => [],
    } : undefined,
    async (input, folder) => {
      const file = path.join(folder, 'bin', path.basename(input));
      fs.mkdirSync(path.dirname(file), { recursive: true });
      const incoming = fs.readFileSync(input, 'utf8');
      const current = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : undefined;
      replace(file, current, current === undefined ? incoming : shader(current, incoming), false);
    },
    'bloodborne-bbport',
  );
}
module.exports = { bake, sync, shader, register };
