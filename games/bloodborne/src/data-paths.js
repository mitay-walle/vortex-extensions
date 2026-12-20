'use strict';
const fs = require('fs').promises;
const path = require('path');

// Build once per installation from the immutable game, never from the
// overlay. Skip links, so a mod cannot introduce its own lookup targets.
async function inventory(game, roots) {
  const names = new Map();
  async function visit(parts) {
    let list;
    try {
      list = await fs.readdir(path.join(game, 'dvdroot_ps4', ...parts), { withFileTypes: true });
    } catch (error) {
      if (error.code === 'ENOENT') return;
      throw error;
    }
    for (const entry of list) {
      if (!parts.length && !roots.has(entry.name.toLowerCase())) continue;
      const next = [...parts, entry.name];
      if (entry.isDirectory()) await visit(next);
      else if (entry.isFile() && parts.length) {
        const key = entry.name.toLowerCase();
        if (!names.has(key)) names.set(key, []);
        names.get(key).push(next);
      }
    }
  }
  await visit([]);
  return names;
}

function lookup(parts, names, root) {
  const lower = parts.map((p) => p.toLowerCase());
  let matches = names?.get(lower.at(-1));
  if (root) matches = matches?.filter((m) => m[0].toLowerCase() === root);
  if (!matches?.length) return;
  let length = 1;
  for (; length < parts.length; length++) {
    const next = matches.filter((m) => m.at(-length - 1)?.toLowerCase() === lower.at(-length - 1));
    if (!next.length) break;
    matches = next;
  }
  const directories = matches.map((m) => m.slice(0, -1).join('/')).sort();
  return { directories, group: parts.slice(0, -length).join('/') };
}

async function resolve(rows, choose, t) {
  const selected = new Map();
  for (const row of rows) {
    if (!row.directories) continue;
    const { directories, source } = row;
    const key = JSON.stringify([row.group, directories]);
    if (!selected.has(key)) {
      if (!choose) throw Error(t('Choose a game folder for {{path}}.', { path: source }));
      const folder = await choose(directories, source);
      if (!directories.includes(folder)) throw Error(t('No version selected.'));
      selected.set(key, folder);
    }
    row.destination = path.join(selected.get(key), source.split(/[\\/]/).at(-1));
    delete row.directories;
  }
  return rows;
}
module.exports = { inventory, lookup, resolve };
