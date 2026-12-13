'use strict';
const fs = require('fs');
const path = require('path');
const os = require('os');
const { createHash } = require('crypto');
const exec = require('util').promisify(require('child_process').execFile);

// Official github.com/wghost/UPKUtils/releases/tag/7.3 Windows binaries.
// Never run arbitrary executables supplied by a mod on a background deploy.
const hashes = {
  'PatchUPK.exe': '57b666e97cd5e695a561e09618a0be1ac1fca02b247bff5fed42a2949e639da7',
  'DecompressLZO.exe': '49bddd80aae5a6aac5923e5ed0a012eff9f04727f6c78d69b49aec52ec1dbdd9',
};

function validTools(dir) {
  if (!dir) return false;
  try {
    return Object.entries(hashes).every(([name, hash]) => {
      const file = path.join(dir,name);
      return fs.statSync(file).size < 8*1024*1024 && createHash('sha256').update(fs.readFileSync(file)).digest('hex') === hash;
    });
  } catch { return false; }
}

function parse(text, edition) {
  text = text.replace(/^\xEF\xBB\xBF/, '');
  const prefix = edition === 'EW' ? 'XEW/' : '';
  const packages = new Map(), edits = new Map();
  for (const [, block] of text.matchAll(/\/\*<CONFIG>([\s\S]*?)<\/CONFIG>\*\//gi)) {
    let target, section;
    for (const raw of block.split(/\r?\n/)) {
      const line = raw.trim();
      if (!line || line.startsWith('//')) continue;
      const value = line.slice(line.indexOf('=') + 1).trim();
      if (/^FILENAME=/i.test(line)) {
        const name = value.replace(/\\/g, '/');
        if (!/^XComGame\/(?:Config\/[\w .-]+\.ini|Localization\/[a-z]{3}\/[\w .-]+\.[a-z]{3})$/i.test(name))
          throw Error('Unsupported CONFIG path: ' + value);
        target = prefix + name;
        section = undefined;
        if (!edits.has(target)) edits.set(target, []);
      } else if (/^SECTION=/i.test(line)) section = value;
      else if (/^ADDLINE=/i.test(line) && target && section)
        edits.get(target).push([section, value.replace(/\\([a-f0-9]{2})/ig, (_, hex) => String.fromCharCode(parseInt(hex,16)))]);
      else throw Error('Invalid LW Mod Manager CONFIG line: ' + line);
    }
  }
  // Normalize all package directives before passing the script to the CLI.
  // Never allow external binary reads or a path outside the scratch folder.
  if (/[\x00]|(?:MODDED|FUNCTION|BULK)_FILE/i.test(text)) throw Error('Use PatcherGUI for binary sidecars or non-ASCII scripts.');
  const script = text.replace(/^.*UPK_FILE.*$/gim, line => {
    const m = /^\s*UPK_FILE\s*=\s*([a-z0-9_-][a-z0-9_.-]*\.(?:upk|u))\s*(?:\/\/.*)?$/i.exec(line);
    if (!m || /^(con|nul|prn|aux|com\d|lpt\d)\./i.test(m[1])) throw Error('Invalid UPK_FILE directive: ' + line);
    packages.set(m[1], prefix + 'XComGame/CookedPCConsole/' + m[1]);
    return 'UPK_FILE=' + m[1];
  });
  if (!packages.size && !edits.size) throw Error('No supported PatchUPK or CONFIG directives.');
  return { packages, edits, script };
}

function addLines(buffer, edits) {
  const encoding = buffer[0] === 255 && buffer[1] === 254 ? 'utf16le' : 'latin1';
  const content = buffer.toString(encoding);
  const newline = content.includes('\r\n') ? '\r\n' : '\n';
  const lines = content.split(/\r?\n/);
  for (const [section, line] of edits) {
    const header = '[' + section + ']';
    let index = lines.findIndex(l => l.trim().replace(/^\uFEFF|^ï»¿/, '').toLowerCase() === header.toLowerCase());
    if (index < 0) index = lines.push(header) - 1;
    let end = index + 1;
    while (end < lines.length && !/^\s*\[/.test(lines[end])) {
      if (lines[end] === line || (/^arr(Strategic|Tactical)Mutators=/i.test(line) &&
        lines[end].replace(/"/g,'').trim().toLowerCase()===line.replace(/"/g,'').toLowerCase())) lines.splice(end, 1);
      else end++;
    }
    while (end > index + 1 && !lines[end-1].trim()) end--;
    lines.splice(end, 0, line);
  }
  return Buffer.from(lines.join(newline), encoding);
}

async function apply(patch, out, tools) {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'xcom-upk-'));
  const opts = { cwd: temp, windowsHide: true, timeout: 120000, maxBuffer: 16*1024*1024 };
  try {
    const pending = new Map();
    if (patch.packages.size) {
      for (const [name, hash] of Object.entries(hashes)) {
        const bytes = fs.readFileSync(path.join(tools, name));
        if (createHash('sha256').update(bytes).digest('hex') !== hash) throw Error('Expected official UPKUtils 7.3: ' + name);
        fs.writeFileSync(path.join(temp, name), bytes);
      }
      for (const [name, rel] of patch.packages) {
        const input = path.join(out, rel);
        const dest = path.join(temp, name);
        fs.copyFileSync(input, path.join(temp, 'input.bin'));
        try { await exec(path.join(temp,'DecompressLZO.exe'), ['input.bin', name], opts); }
        catch (err) {
          if (!/already decompressed/i.test(err.stdout + err.stderr)) throw err;
          fs.copyFileSync(input, dest);
        }
        pending.set(input, dest);
      }
      fs.writeFileSync(path.join(temp,'patch.txt'), patch.script, 'latin1');
      await exec(path.join(temp,'PatchUPK.exe'), ['patch.txt', '.'], opts);
    }
    for (const [rel, lines] of patch.edits) {
      const target = path.join(out, rel);
      const next = path.join(temp, 'config-' + pending.size);
      const createLoader = /\/DefaultMutatorLoader\.ini$/i.test(rel) && !fs.existsSync(target);
      if (createLoader) fs.mkdirSync(path.dirname(target),{recursive:true});
      fs.writeFileSync(next, addLines(createLoader ? Buffer.alloc(0) : fs.readFileSync(target), lines));
      pending.set(target, next);
    }
    for (const [target, src] of pending) fs.copyFileSync(src, target);
  } finally { fs.rmSync(temp, { recursive:true, force:true }); }
}

// Vortex recreates its merge folder for every deployment and copies the original
// (or .vortex_backup) once for each output. Subsequent patches see earlier edits.
function merger(getStaging, getTools) {
  let root, current;
  const replacements = new Map(), merged = new Set();
  return {
    test(game, discovery) {
      if (game.id !== 'xcom') return undefined;
      root = discovery.path;
      replacements.clear();
      merged.clear();
      return {
        filter(file) {
          const rel = path.relative(getStaging(), file).split(path.sep).slice(1).join('/');
          const marker = /^Vortex XCOM\/Patches\/(EW|EU)\/.+\.xcompatch$/i.exec(rel);
          if (!marker) {
            if (/^(XEW\/)?XComGame\/(CookedPCConsole|Config|Localization)\//i.test(rel)) {
              if (merged.has(rel.toLowerCase()) && replacements.get(rel.toLowerCase())?.toLowerCase() !== file.toLowerCase()) throw Error('Place the replacement before the patch in Vortex: ' + rel);
              replacements.set(rel.toLowerCase(), file);
            }
            return false;
          }
          current = parse(fs.readFileSync(file, 'latin1'), marker[1].toUpperCase());
          return true;
        },
        baseFiles() {
          return [...current.packages.values(), ...current.edits.keys()].map(out => ({
            in: path.join(root, out), out: path.normalize(out),
          }));
        },
      };
    },
    async merge(file, out) {
      for (const rel of [...current.packages.values(), ...current.edits.keys()]) {
        const key = rel.toLowerCase();
        const mod = path.relative(getStaging(),file).split(path.sep)[0];
        const sibling = path.join(getStaging(),mod,rel);
        if (fs.existsSync(sibling)) {
          if (merged.has(key) && replacements.get(key)?.toLowerCase() !== sibling.toLowerCase())
            throw Error('Place the replacement before the patch in Vortex: ' + rel);
          replacements.set(key,sibling);
        }
        if (!merged.has(key) && replacements.has(key)) {
          fs.mkdirSync(path.dirname(path.join(out,rel)), { recursive:true });
          fs.copyFileSync(replacements.get(key), path.join(out,rel));
        }
        merged.add(key);
      }
      try { await apply(current, out, current.packages.size ? await getTools() : undefined); }
      catch (err) { throw Error(path.basename(file) + ': ' + err.message + '\n' + (err.stdout || '').slice(-500)); }
    },
  };
}

// PatcherGUI removes the compression indicator when a UPK is decompressed.
// Keep an adjacent reversible rename. Never overwrite a newer Steam copy.
function syncSizes(root, files) {
  const suffix = '.xcom-vortex-original';
  const active = new Set(files.filter(f => f.source === '__merged' || f.merged?.length)
    .map(f => f.relPath.replace(/\\/g,'/').toLowerCase()));
  const staged = new Set(files.map(f => f.relPath.replace(/\\/g,'/').toLowerCase()));
  if (staged.has('xew/binaries/win32/xcomew.exe') && staged.has('xew/xcomgame/cookedpcconsole/longwar.upk'))
    for (const pkg of ['engine','xcomgame','xcomstrategygame']) active.add('xew/xcomgame/cookedpcconsole/'+pkg+'.upk');
  for (const prefix of ['', 'XEW/']) {
    const rel = prefix + 'XComGame/CookedPCConsole/';
    const dir = path.join(root,rel);
    if (!fs.existsSync(dir)) continue;
    for (const item of fs.readdirSync(dir,{withFileTypes:true})) {
      if (!item.isFile()) continue;
      const saved = item.name.endsWith(suffix);
      const name = saved ? item.name.slice(0,-suffix.length) : item.name;
      if (!/\.(upk|u)\.uncompressed_size$/i.test(name)) continue;
      const original = path.join(dir,name);
      const backup = original + suffix;
      const required = active.has((rel + name.slice(0,-'.uncompressed_size'.length)).toLowerCase());
      if (saved === required) continue;
      if (fs.existsSync(saved ? original : backup)) throw Error('New compression metadata found. Compare both copies: ' + original);
      fs.renameSync(saved ? backup : original, saved ? original : backup);
    }
  }
}

module.exports = { parse, apply, merger, addLines, hashes, syncSizes, validTools };
