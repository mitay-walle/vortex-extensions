'use strict';
const fs = require('fs');
const path = require('path');
const { pathToFileURL } = require('url');

// Only use files listed in this archive. Never follow a README link or
// accidentally show an image from another option, backup or parent directory.
function details(list, dir, folders) {
  const media = new Map(), cache = new Map();
  for (const { name } of list) {
    if (/\.(png|jpe?g|webp|txt)$/i.test(name)) media.set(name.toLowerCase(), name);
  }
  function find(candidates, limit) {
    if (!dir) return;
    for (const key of candidates) {
      const entry = media.get(key.toLowerCase());
      if (!entry) continue;
      try {
        const base = fs.realpathSync(dir);
        const file = fs.realpathSync(path.resolve(base, entry));
        const rel = path.relative(base, file);
        if (!rel || path.isAbsolute(rel) || rel.split(path.sep)[0] === '..') continue;
        const stat = fs.statSync(file);
        if (stat.isFile() && stat.size > 0 && stat.size <= limit) return file;
      } catch { /* Missing optional media must not block installation. */ }
    }
  }
  return name => {
    if (cache.has(name)) return cache.get(name);
    const parts = name.split('/');
    const leaf = parts.pop();
    const prefix = parts.length ? parts.join('/') + '/' : '';
    const local = name ? name + '/' : '';
    const images = ['preview', 'screenshot', 'image', 'cover'];
    const stems = [...images.map(s => local + s), local + leaf, name, prefix + 'images/' + leaf,
      prefix + 'previews/' + leaf, ...images.map(s => prefix + s), ...images].filter(Boolean);
    const image = find(stems.flatMap(s => ['.png', '.jpg', '.jpeg', '.webp'].map(ext => s + ext)), 16 * 1024 * 1024);
    const text = find([local + 'description.txt', local + 'readme.txt', name + '.txt',
      prefix + 'description.txt', prefix + 'readme.txt', 'description.txt', 'readme.txt'], 256 * 1024);
    let description;
    if (text) {
      try { description = fs.readFileSync(text, 'utf8').trim().slice(0, 8000); }
      catch { /* Show the actual files instead. */ }
    }
    const files = folders.get(name).map(row => row.destination);
    const info = { image: image && pathToFileURL(image).href, description, files };
    cache.set(name, info);
    return info;
  };
}
// InstallManager extracts into <modId>.installing. Only use the download
// attached to that exact installation, never a fuzzy match on the filename.
function downloadInfo(state, dir) {
  const id = dir && path.basename(dir).match(/^(.+)\.installing$/i)?.[1];
  const archive = id && state.persistent?.mods?.bloodborne?.[id]?.archiveId;
  const nexus = archive && state.persistent?.downloads?.files?.[archive]?.modInfo?.nexus;
  const mod = nexus?.modInfo;
  if (!mod || mod.domain_name !== 'bloodborne' || mod.contains_adult_content !== false) return {};
  const match = /^https:\/\/staticdelivery\.nexusmods\.com\/mods\/2708\/images\/(\d+)\/[\w.-]+\.(?:png|jpe?g|webp)$/i
    .exec(mod.picture_url);
  const cover = match && match[1] === String(mod.mod_id) ? mod.picture_url : undefined;
  const description = nexus.fileInfo?.description;
  return { cover, title: mod.name, description: typeof description === 'string' &&
    description.replace(/<br\s*\/?>/gi, '\n').trim().slice(0, 8000) };
}
module.exports = { details, downloadInfo };
