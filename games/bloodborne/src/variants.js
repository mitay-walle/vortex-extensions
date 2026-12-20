'use strict';
const path = require('path');

// A complete set can be offered for different equipment IDs. Such alternatives
// share no destination paths. Match only equivalent sibling sets, never mixed
// packages or the male/female and near/distant parts inside one set.
function armour(group, rows) {
  if (!/(?:^|[ _-])set$/i.test(group) || /(^|\/)mods\//i.test(group)) return;
  const slots = new Set(), ids = new Set();
  for (const row of rows) {
    const m = /^parts[\\/](am|bd|hd|lg)_([fm])_(\d{4})(_l)?\.partsbnd\.dcx$/i.exec(row.destination);
    if (!m) return;
    ids.add(m[3]);
    slots.add((m[1] + m[2] + (m[4] || '')).toLowerCase());
  }
  if (ids.size !== 1 || !['am', 'bd', 'hd', 'lg'].every(s => slots.has(s + 'f') && slots.has(s + 'm'))) return;
  return JSON.stringify([path.posix.dirname(group), [...slots].sort()]);
}

async function select(rows, choose, t, list = [], dir) {
  const destinations = new Map(), folders = new Map(), sets = new Map();
  for (const row of rows) {
    const key = row.destination.toLowerCase();
    if (!destinations.has(key)) destinations.set(key, new Set());
    const owners = destinations.get(key);
    if (owners.has(row.group)) throw Error(t('Duplicate file {{path}}', { path: key }));
    owners.add(row.group);
    if (!folders.has(row.group)) folders.set(row.group, []);
    folders.get(row.group).push(row);
  }
  for (const [name, files] of folders) {
    const shape = armour(name, files);
    if (!shape) continue;
    if (!sets.has(shape)) sets.set(shape, new Set());
    sets.get(shape).add(name);
  }
  const rejected = new Set();
  const details = require('./variant-details').details(list, dir, folders);
  const sortNames = (a, b) => a.localeCompare(b, 'en', { numeric: true });
  // Batch only disjoint choices. A folder shared by different questions
  // can disappear after an earlier answer, so resolve those sequentially.
  if (choose?.multiple) {
    const questions = new Map(), owners = new Map();
    for (const groups of [sets, destinations]) {
      for (const names of groups.values()) {
        if (names.size < 2) continue;
        const key = JSON.stringify([...names].sort());
        if (questions.has(key)) continue;
        const options = [...names].sort(sortNames);
        const paths = options.flatMap(n => folders.get(n).map(r => r.destination));
        const kind = groups === sets ? 'set'
          : paths.every(p => /^parts[\\/]wp_/i.test(p)) ? 'weapon'
          : paths.every(p => /^parts[\\/](am|bd|lg|hd)_/i.test(p)) ? 'armour' : 'other';
        const slots = new Set(paths.map(p => /^parts[\\/](am|bd|lg|hd)_/i.exec(p)?.[1].toLowerCase()));
        const slot = slots.size === 1 ? [...slots][0] : undefined;
        const file = kind === 'other' && new Set(paths).size === 1 ? path.basename(paths[0]) : undefined;
        questions.set(key, { options, kind, slot, file });
        for (const name of names) owners.set(name, (owners.get(name) || 0) + 1);
      }
    }
    const batch = [...questions.values()].filter(q => q.options.every(n => owners.get(n) === 1));
    if (batch.length) {
      const answers = await choose.multiple(batch, details, dir);
      batch.forEach(({ options }, i) => {
        if (!options.includes(answers?.[i])) throw Error(t('No version selected.'));
        for (const name of options) if (name !== answers[i]) rejected.add(name);
      });
    }
  }
  async function resolve(groups, equipment) {
    // Ask about the complete set of alternatives before any subset of it.
    for (const owners of [...groups.values()].filter(g => g.size > 1).sort((a, b) => b.size - a.size)) {
      if (owners.size < 2) continue;
      const options = [...owners].filter(name => !rejected.has(name));
      if (options.length < 2) continue;
      if (!choose) throw Error(t('Select one version interactively or repack one option.'));
      const selected = choose.multiple
        ? (await choose.multiple([{ options: options.sort(sortNames), kind: equipment ? 'set' : 'other' }], details, dir))?.[0]
        : await choose(options, undefined, equipment);
      if (!options.includes(selected)) throw Error(t('No version selected.'));
      for (const name of options) if (name !== selected) rejected.add(name);
    }
  }
  await resolve(sets, true);
  await resolve(destinations, false);
  return rows.filter(r => !rejected.has(r.group));
}

module.exports = { select };
