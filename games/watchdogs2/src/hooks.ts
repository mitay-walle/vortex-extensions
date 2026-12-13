// Native Watch Dogs 2 installer and deploy checks. Archive examples are in hooks.test.ts.

import * as fs from 'node:fs';
import * as path from 'node:path';

type Instruction =
  | { type: 'copy'; source: string; destination: string }
  | { type: 'error'; value: 'fatal'; source: string };

const GAME = 'Watch Dogs 2';
const GAME_ID = 'watchdogs2';

const REDIRECTOR_URL = 'https://www.nexusmods.com/watchdogs2/mods/385';

/** Loose files for WD2 Redirector (mod 385): it loads them as if they were inside patch3. */
export const REDIRECTOR_DIR = 'data_win64/RedirectorData';
/** Nomad ScriptHook's folder in bin/ (mods 189, 238, 242, 303, 359, 392 give this path). */
export const SCRIPTHOOK_DIR = 'bin/ScriptHook';
/** Where trainer menu plugins go; each needs an `include("<file>")` line in menu.lua there. */
export const TRAINER_MENU_DIR = `${SCRIPTHOOK_DIR}/data/scripts/trainer/menu`;

const isDirectory = (archivePath: string): boolean => /[\\/]$/.test(archivePath);
const segmentsOf = (archivePath: string): string[] => archivePath.split(/[\\/]/).filter(s => s.length > 0);
const lower = (s: string): string => s.toLowerCase();
const extOf = (name: string): string => {
  const dot = name.lastIndexOf('.');
  return dot === -1 ? '' : name.slice(dot + 1).toLowerCase();
};

/** A packed patch archive pair: patch3.dat/.fat (most mods), patch2 (mods 153, 404), patch3_german.fat (350). */
export const PACKED = /^[^\\/]*\.(dat|fat)$/i;

/**
 * Top folders of the game's patch archives, seen in loose-file mods on Nexus: generated (4, 161,
 * 255, 356, 381), graphics (365-368, 394), engine (255), animations (356, 404), languages and ui
 * (405), world (173: "put the world folder in your unpacked patch folder"). The rest are
 * # unverified guesses at other Dunia/Disrupt archive roots, listed so a loose mod using them is
 * not refused.
 */
export const ARCHIVE_ROOTS = new Set([
  'generated', 'graphics', 'engine', 'animations', 'languages', 'ui', 'world', 'worlds', 'sequences',
  'domino', 'sound', 'soundbinary', 'characters', 'gfx', 'entitylibrary', 'videos',
]);

/** Folders that stand for "the inside of patch3" in loose-file mods: `patch/` (145, 365, 381), `loose_patch_files/` (405). */
const PATCH_FOLDERS = new Set(['patch', 'patch3', 'patch_unpacked', 'patch3_unpacked', 'loose_patch_files', 'redirectordata']);

/** File types only the game's archives use; such a file must land in RedirectorData. */
const LOOSE_EXTENSIONS = new Set(['lib', 'obj', 'xbt', 'xbg', 'mab', 'loc', 'bnk', 'spk', 'sbao', 'feu', 'markup', 'material', 'cbatch', 'xml', 'bin']);

/** Engine-side libraries and plugin configs that sit beside WatchDogs2.exe in bin/. */
const BIN_EXTENSIONS = new Set(['asi', 'dll', 'addon', 'addon64', 'ini', 'fx', 'fxh']);

/** Folders that live in bin/ and are kept whole: ReShade's and Luma's (396), WD2 Radio's (388). */
const BIN_FOLDERS = new Set(['reshade-shaders', 'reshade-presets', 'reshade', 'luma', 'wd2radio']);

/** Files the WATCH_DOGS 2 Extended mod (82) reads from the game root. */
const ROOT_FILE = /^wd2e_.*\.txt$/i;

/** Readmes, screenshots and OS litter: never installed, wherever they are. */
const JUNK_FILE = /^(desktop\.ini|thumbs\.db|\.ds_store)$/i;
const DOC_EXTENSIONS = new Set(['txt', 'md', 'pdf', 'url', 'htm', 'html', 'rtf', 'nfo', 'doc', 'docx', 'sha256', 'log']);
const IMAGE_EXTENSIONS = new Set(['png', 'jpg', 'jpeg', 'gif', 'webp', 'bmp']);

/** Programs: an archive of nothing but these (and their libraries) is a modding tool. */
const PROGRAM_EXTENSIONS = new Set(['exe', 'py', 'ps1', 'jar']);
const DISRUPT_MANAGER_EXE = 'disruptmanager.exe';

interface Options {
  choose?: (folders: string[]) => Promise<string>;
  confirmRoot?: (files: string[]) => Promise<boolean>;
  zip?: {
    list(file: string, options: object, visit: (items: { name: string; attr?: string }[]) => void): Promise<unknown>;
    add(file: string, paths: string[], options: object): Promise<unknown>;
  };
}

/** Installer scripts shipped next to a mod's files (392, 405). Never installed. */
const SCRIPT_EXTENSIONS = new Set(['bat', 'cmd', 'ps1', 'vbs']);

/** Folders holding the vanilla files a mod's own installer restores (404 `restore_stock/`). */
const BACKUP_FOLDER = /^(restore.*|backups?|original.*|vanilla|uninstall.*|.*_backup|save|sauvegarde)$/i;
// `save`: 374 ships the vanilla WD2E patch3 as data_win64/save/ ("sauvegarde", backup). Real saved
// games are recognised by their .save files before this is used.

/**
 * Vanilla files of ScriptHook's `data/lua/game/` that config mods replace (232 ships a bare
 * GraphicKits.lua: "Drag GraphicKits.lua to your Scripthook/data/lua/game folder").
 */
const SCRIPTHOOK_GAME_LUA = /^graphickits\.lua$/i;

/**
 * Bare loose files with a known place inside the archives (the mod pages give these paths):
 * .lib/.obj go to generated/databases/generic (296, 297, 300, 304, 309, 391), .loc to languages/
 * (WD2E translations 258, 262, 329, 333, 350, 374), gfx_*.xbt to graphics/gfx/_common (301).
 */
const bareLoosePath = (name: string): string | undefined => {
  const ext = extOf(name);
  if (ext === 'lib' || ext === 'obj') return `generated/databases/generic/${name}`;
  if (ext === 'loc') return `languages/${name}`;
  if (ext === 'xbt' && /^gfx_/i.test(name)) return `graphics/gfx/_common/${name}`;
  return undefined;
};

const fatal = (message: string): { instructions: Instruction[] } => ({
  instructions: [{ type: 'error', value: 'fatal', source: `${GAME}: ${message}` }],
});

interface Entry {
  source: string;
  segs: string[];
  name: string;
  ext: string;
}

/** The mod's name, from the staging folder Vortex installs into. */
const modName = (destinationPath: string): string =>
  path.basename(destinationPath.replace(/[\\/]+$/, '')).replace(/\.installing$/i, '') || 'tool';

const isDoc = (e: Entry): boolean =>
  DOC_EXTENSIONS.has(e.ext) && !ROOT_FILE.test(e.name);

/** Index of the first segment (folders only) for which `test` holds, or -1. */
const folderIndex = (segs: string[], test: (seg: string) => boolean): number =>
  segs.slice(0, -1).findIndex(test);

/** Only offer alternatives at the shallowest game root, ignoring restore copies. */
const findGameRoot = async (entries: Entry[], choose: Options['choose']): Promise<string[] | undefined | Error> => {
  const candidates = new Map<string, string[]>();
  for (const e of entries) {
    if (e.segs.some(s => BACKUP_FOLDER.test(s))) continue;
    const dirs = e.segs.slice(0, -1);
    const dataAt = dirs.findIndex(s => lower(s) === 'data_win64');
    const binAt = dirs.findIndex(s => lower(s) === 'bin');
    let root: string[] | undefined;
    if (dataAt !== -1) root = dirs.slice(0, dataAt);
    else if (binAt !== -1) root = dirs.slice(0, binAt);
    else if (ROOT_FILE.test(e.name)) root = dirs;
    if (root !== undefined) candidates.set(root.map(lower).join('/'), root);
  }
  if (candidates.size === 0) return undefined;
  const roots = [...candidates.values()];
  const depth = Math.min(...roots.map(r => r.length));
  const shallowest = roots.filter(r => r.length === depth);
  if (shallowest.length > 1) {
    if (choose) return (await choose(shallowest.map(r => r.join('/')))).split('/');
    return new Error(
      `the archive has several game folders side by side (${shallowest.map(r => r.join('/') || '(root)').join(', ')}). `
      + 'They are alternatives: unpack it and install the one you want.',
    );
  }
  return shallowest[0];
};

/** Game-folder archives: `data_win64/` and `bin/` under the root, plus WD2E's config files. */
const installGameRoot = (entries: Entry[], root: string[]): Map<string, string> => {
  const placed = new Map<string, string>();
  const rootKey = root.map(lower);
  for (const e of entries) {
    if (!rootKey.every((s, i) => lower(e.segs[i] ?? '') === s)) continue;
    const rel = e.segs.slice(root.length);
    if (rel.some(s => BACKUP_FOLDER.test(s))) continue;
    const top = lower(rel[0]!);
    const keep = rel.length === 1 ? ROOT_FILE.test(e.name) : (top === 'data_win64' || top === 'bin');
    if (!keep || SCRIPT_EXTENSIONS.has(e.ext) || (rel.length > 1 && isDoc(e))) continue;
    placed.set(e.source, rel.join('/'));
  }
  return placed;
};

// Keep known standalone utilities separate from engine executables.
const utility = (e: Entry) => e.ext !== 'exe'
  || /pioneer|opendogs|bundler|profileinspector|pack(er)?|manager|converter|editor|tool|installer|setup/i.test(e.name);

/** Is this archive a standalone program (Pioneer 372, OpenDogs 185, WD2 Mod Bundler 249, ...)? */
const isTool = (entries: Entry[]): boolean => {
  const programs = entries.filter(e => PROGRAM_EXTENSIONS.has(e.ext));
  if (programs.length === 0 || programs.some(e => !utility(e))) return false;
  const gameContent = entries.some(e =>
    PACKED.test(e.name) || ['asi', 'addon', 'addon64', 'lua', 'save'].includes(e.ext)
    || bareLoosePath(e.name) !== undefined
    || e.segs.slice(0, -1).some(s => ARCHIVE_ROOTS.has(lower(s)) || PATCH_FOLDERS.has(lower(s)) || BIN_FOLDERS.has(lower(s)) || lower(s) === 'scripthook'));
  if (gameContent) return false;
  // A ReShade preset shipped with an optional helper program in a subfolder (319: the preset .ini at
  // the top, nvidiaProfileInspector.exe two folders down) is not a tool.
  const programDepth = Math.min(...programs.map(e => e.segs.length));
  return !entries.some(e => BIN_EXTENSIONS.has(e.ext) && e.segs.length < programDepth);
};

/** Strips the folders every file shares (Vortex's own `stripCommonRoot`). */
const commonRootLength = (entries: Entry[]): number => {
  if (entries.length === 0) return 0;
  const first = entries[0]!.segs.slice(0, -1).map(lower);
  let n = first.length;
  for (const e of entries) {
    const dirs = e.segs.slice(0, -1).map(lower);
    let i = 0;
    while (i < n && i < dirs.length && dirs[i] === first[i]) i++;
    n = i;
  }
  return n;
};

/** Folders of an archive that hold a program; their contents are the program's, not the mod's. */
const programFolders = (entries: Entry[]): string[] =>
  entries.filter(e => PROGRAM_EXTENSIONS.has(e.ext) && utility(e) && e.segs.length > 1)
    .map(e => e.segs.slice(0, -1).map(lower).join('/'));

interface Classified {
  placed: Map<string, string>;
  unplaceable: string[];
}

/** Places every file of an archive that is not a game-folder or tool archive. */
const classify = (entries: Entry[], name: string): Classified => {
  const placed = new Map<string, string>();
  const unplaceable: string[] = [];
  const isPacked = (e: Entry) => PACKED.test(e.name)
    && !e.segs.some(s => BACKUP_FOLDER.test(s) || PATCH_FOLDERS.has(lower(s)));
  const hasPacked = entries.some(isPacked);
  const toolDirs = programFolders(entries);
  const inToolDir = (e: Entry): boolean => {
    const dir = e.segs.slice(0, -1).map(lower).join('/');
    return toolDirs.some(t => dir === t || dir.startsWith(`${t}/`));
  };
  // Keep the relative layout of binary plugins and their supporting files.
  // Limit this to binary bundles: a preset with optional utilities is handled below.
  const binaries = entries.filter(e => (['dll', 'asi', 'addon', 'addon64'].includes(e.ext)
    || (e.ext === 'exe' && !utility(e))) && !inToolDir(e)
    && !e.segs.some(s => BACKUP_FOLDER.test(s) || lower(s) === 'scripthook'));
  if (binaries.length && !hasPacked && !entries.some(e => e.ext === 'lua' || bareLoosePath(e.name))) {
    const depth = commonRootLength(binaries);
    const root = binaries[0]!.segs.slice(0, depth).join('/');
    for (const e of entries) {
      if (!inside(e, root) || isDoc(e) || inToolDir(e) || e.segs.some(s => BACKUP_FOLDER.test(s))
        || SCRIPT_EXTENSIONS.has(e.ext) || e.ext === 'nip' || (PROGRAM_EXTENSIONS.has(e.ext) && utility(e))) continue;
      placed.set(e.source, 'bin/' + e.segs.slice(depth).join('/'));
    }
    return { placed, unplaceable };
  }
  // The contents of ScriptHook's data folder without the folder (261: `lua/`, `scripts/` and
  // `config.json` at the archive root): the folder depth holding `lua/` or `scripts/` with .lua in it.
  const dataLevel = entries
    .filter(e => e.ext === 'lua')
    .map(e => e.segs.slice(0, -1).findIndex(s => ['lua', 'scripts'].includes(lower(s))))
    .filter(i => i !== -1)
    .reduce((min, i) => Math.min(min, i), Infinity);

  // ScriptHook packages: a folder with manifest.json and one or more Lua scripts (359, 379, 392).
  const packageDirs = entries
    .filter(e => lower(e.name) === 'manifest.json')
    .map(parent)
    .filter(folder => entries.some(e => e.ext === 'lua' && inside(e, folder)));

  for (const e of entries) {
    const dirs = e.segs.slice(0, -1);
    const ldirs = dirs.map(lower);
    if (dirs.some(s => BACKUP_FOLDER.test(s)) || inToolDir(e)) continue;
    if (e.ext === 'exe' && !utility(e)) {
      placed.set(e.source, `bin/${e.name}`);
      continue;
    }
    if (PROGRAM_EXTENSIONS.has(e.ext) || SCRIPT_EXTENSIONS.has(e.ext) || e.ext === 'nip') continue;

    // ScriptHook, given with its own folder name (303 `ScriptHook/data/scripts/...`)
    const sh = ldirs.indexOf('scripthook');
    if (sh !== -1) {
      if (!isDoc(e)) placed.set(e.source, `${SCRIPTHOOK_DIR}/${e.segs.slice(sh + 1).join('/')}`);
      continue;
    }
    // ScriptHook's data folder (171 "copy the data folder into your ScriptHook directory")
    const data = ldirs.findIndex((s, i) => s === 'data' && ['scripts', 'lua'].includes(ldirs[i + 1] ?? ''));
    if (data !== -1) {
      if (!isDoc(e)) placed.set(e.source, `${SCRIPTHOOK_DIR}/${e.segs.slice(data).join('/')}`);
      continue;
    }
    // a script package folder, 359 `LuaU/main.lua`; one at the archive root is named after the mod
    const pkg = packageDirs.find(p => inside(e, p));
    if (pkg !== undefined) {
      if (isDoc(e)) continue;
      const depth = pkg === '' ? 0 : pkg.split('/').length;
      const folder = depth === 0 ? name : e.segs[depth - 1]!;
      placed.set(e.source, `${SCRIPTHOOK_DIR}/data/scripts/${[folder, ...e.segs.slice(depth)].join('/')}`);
      continue;
    }
    // the contents of ScriptHook/data, without the folder (261); config.json beside lua/ goes along
    // (# unverified that ScriptHook reads it from data/: 261's page doesn't say)
    if (dataLevel !== Infinity && e.segs.length > dataLevel
      && (['lua', 'scripts'].includes(ldirs[dataLevel] ?? '') || (dirs.length === dataLevel && e.ext === 'json'))) {
      if (!isDoc(e)) placed.set(e.source, `${SCRIPTHOOK_DIR}/data/${e.segs.slice(dataLevel).join('/')}`);
      continue;
    }
    if (e.ext === 'lua') {
      placed.set(e.source, SCRIPTHOOK_GAME_LUA.test(e.name)
        ? `${SCRIPTHOOK_DIR}/data/lua/game/${e.name}`
        : `${TRAINER_MENU_DIR}/${e.name}`);
      continue;
    }

    // bin/ folders kept whole (ReShade shaders, Luma's shaders, WD2 Radio's base files)
    const binFolder = ldirs.findIndex(s => BIN_FOLDERS.has(s));
    if (binFolder !== -1) {
      placed.set(e.source, `bin/${e.segs.slice(binFolder).join('/')}`);
      continue;
    }

    if (isPacked(e)) {
      const worlds = ldirs.indexOf('worlds');
      placed.set(e.source, 'data_win64/' + (worlds < 0 ? e.name : e.segs.slice(worlds).join('/')));
      continue;
    }
    // loose files of the game's archives, for WD2 Redirector
    const patchAt = ldirs.findIndex(s => PATCH_FOLDERS.has(s));
    const archiveRoot = ldirs.findIndex(s => ARCHIVE_ROOTS.has(s));
    if (patchAt !== -1 || archiveRoot !== -1) {
      // a packed patch next to them: they are the "for merging" copy of the same mod (4, 356)
      if (hasPacked || isDoc(e)) continue;
      const from = patchAt !== -1 ? patchAt + 1 : archiveRoot;
      placed.set(e.source, `${REDIRECTOR_DIR}/${e.segs.slice(from).join('/')}`);
      continue;
    }

    if (ROOT_FILE.test(e.name)) { placed.set(e.source, e.name); continue; }
    if (BIN_EXTENSIONS.has(e.ext)) { placed.set(e.source, `bin/${e.name}`); continue; }

    const loose = bareLoosePath(e.name);
    if (loose !== undefined) { placed.set(e.source, `${REDIRECTOR_DIR}/${loose}`); continue; }

    if (JUNK_FILE.test(e.name) || isDoc(e) || IMAGE_EXTENSIONS.has(e.ext) || e.ext === 'json' || e.ext === 'config') continue;
    if (LOOSE_EXTENSIONS.has(e.ext) || e.ext === '') unplaceable.push(e.source);
  }
  return { placed, unplaceable };
};

const parent = (e: Entry) => e.segs.slice(0, -1).join('/');
const inside = (e: Entry, folder: string) =>
  !folder || lower(e.segs.join('/')).startsWith(lower(folder) + '/');

// Vortex extracts to a temporary directory. Generated ZIPs stay there until Vortex
// copies the selected files into staging and cleans up the extraction.
async function packages(entries: Entry[], temp: string, zip: Options['zip']) {
  const placed = new Map<string, string>();
  if (!zip) return placed;
  const roots: string[] = [];
  const names = new Set<string>();
  const destination = (name: string) => {
    const stem = name.replace(/\.zip$/i, '').replace(/[<>:"|?*]/g, '_') || 'Package';
    let file = stem + '.zip';
    for (let n = 2; names.has(lower(file)); ++n) file = stem + '_' + n + '.zip';
    names.add(lower(file));
    return 'Disrupt_Manager/Watch Dogs 2/' + file;
  };
  const markers = entries.filter(e => lower(e.name) === 'info.xml')
    .sort((a, b) => a.segs.length - b.segs.length);
  for (const marker of markers) {
    if (!roots.some(root => inside(marker, root))) roots.push(parent(marker));
  }
  for (const e of entries.filter(e => e.ext === 'zip')) {
    let found = false;
    try {
      await zip.list(path.join(temp, e.source), {}, items => {
        if (items.some(i => !i.attr?.includes('D') && lower(i.name) === 'info.xml')) found = true;
      });
    } catch { continue; } // An unrelated or unreadable nested archive is not a package.
    if (found) placed.set(e.source, destination(e.name));
  }
  if (!roots.length) return placed;
  const output = await fs.promises.mkdtemp(path.join(temp, '.wd2-'));
  for (const root of roots) {
    const depth = root ? root.split('/').length : 0;
    const paths = new Set(entries.filter(e => inside(e, root) && !placed.has(e.source))
      .map(e => path.join(temp, ...e.segs.slice(0, depth + 1))));
    const dest = destination(root ? path.basename(root) : modName(temp));
    const file = path.join(output, path.basename(dest));
    await zip.add(file, [...paths], { raw: ['-tzip'] });
    placed.set(path.relative(temp, file), dest);
  }
  return placed;
}

async function selectVariants(placed: Map<string, string>, choose: NonNullable<Options['choose']>) {
  const packed = [...placed].filter(([, dest]) => /^data_win64\/[^/]+\.(dat|fat)$/i.test(dest));
  const folder = (file: string) => segmentsOf(file).slice(0, -1).join('/') || '.';
  const indexes = packed.filter(([, dest]) => /\.fat$/i.test(dest));
  const folders = [...new Set((indexes.length ? indexes : packed).map(([file]) => folder(file)))];
  if (folders.length > 1 || (folders.length === 1 && packed.some(([file]) => folder(file) !== folders[0]))) {
    const selected = folders.length > 1 ? await choose(folders) : folders[0];
    for (const [file] of packed) if (folder(file) !== selected) placed.delete(file);
  }

  // Group collisions by the source folders, so related replacements use the
  // same selection and independent options get their own question.
  const groups = new Map<string, string[]>();
  for (const [file, dest] of placed) {
    const key = lower(dest);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key)!.push(file);
  }
  const choices = new Map<string, string>();
  for (const [dest, files] of groups) {
    if (files.length < 2) continue;
    const prefixes = files.map(file => {
      const parts = segmentsOf(file);
      const relative = dest.slice(REDIRECTOR_DIR.length + 1);
      if (dest.startsWith(lower(REDIRECTOR_DIR) + '/') && lower(parts.join('/')).endsWith(relative)) {
        return parts.slice(0, -segmentsOf(relative).length).join('/') || '.';
      }
      return folder(file);
    });
    if (new Set(prefixes.map(lower)).size !== files.length) continue;
    const options = [...prefixes].sort();
    const key = JSON.stringify(options);
    if (!choices.has(key)) choices.set(key, await choose(options));
    files.forEach((file, i) => { if (prefixes[i] !== choices.get(key)) placed.delete(file); });
  }
}

const toInstructions = (placed: Map<string, string>): { instructions: Instruction[] } | Error => {
  const byDestination = new Map<string, string[]>();
  for (const [source, destination] of placed) {
    const key = lower(destination);
    byDestination.set(key, [...(byDestination.get(key) ?? []), source]);
  }
  const variants = [...byDestination.values()].filter(list => list.length > 1);
  if (variants.length > 0) {
    return new Error(
      `the archive has several files that would install to the same place (${variants.map(list => list.join(' / ')).join('; ')}). `
      + 'They are alternatives: unpack it and install the one you want.',
    );
  }
  return {
    instructions: [...placed].map(([source, destination]) => ({ type: 'copy' as const, source, destination })),
  };
};

/**
 * Installs any Watch Dogs 2 mod. Every file gets its path relative to the game folder (the one
 * holding bin/ and data_win64/), so all mods share one mod type and Vortex sees every conflict:
 * WD2E-based game-folder mods and plain patch3 mods both write data_win64/patch3.dat.
 *
 * Save mods are staged for import. Disrupt Manager packages are ZIPs. An archive
 * with a game folder (data_win64/, bin/, WD2E_Config.txt) is installed as that folder; a
 * standalone program goes to tools/<mod name>/; anything else is placed file by file (see
 * classify): packed patches to data_win64/, loose archive files to data_win64/RedirectorData/,
 * ASI/DLL/ReShade files to bin/, Lua scripts into bin/ScriptHook/.
 */
export async function installWatchDogs2(
  files: string[],
  destinationPath: string,
  _gameId: string,
  options: Options = {},
): Promise<{ instructions: Instruction[] }> {
  if (files.some(file => /^[\\/]|:/.test(file) || segmentsOf(file).some(s => /^\.{1,2} *$/.test(s)))) {
    return fatal('unsafe archive path.');
  }
  const entries: Entry[] = files
    .filter(f => !isDirectory(f))
    .map(source => {
      const segs = segmentsOf(source);
      const name = segs[segs.length - 1] ?? source;
      return { source, segs, name, ext: extOf(name) };
    })
    .filter(e => !e.segs.some(s => s === '__MACOSX') && !JUNK_FILE.test(e.name));

  // Ubisoft saves are numbered .save files in a folder named after the game's Ubisoft id
  // (3619 Steam, 2688 Ubisoft Connect: mods 99, 107, 266). Vortex cannot infer the account-id
  // directory, so stage the save folder under tools/ for a deliberate, backed-up manual import.
  const saveEntries = entries.filter(e => e.ext === 'save');
  if (saveEntries.length > 0) {
    const gameFolders = new Set<string>();
    const staged = new Map<string, string>();
    for (const entry of saveEntries) {
      const gameFolderIndex = folderIndex(entry.segs, s => s === '3619' || s === '2688');
      if (gameFolderIndex < 0 || !/^\d+\.save$/i.test(entry.name)) {
        return fatal('this save archive must contain numbered .save files under a 3619 or 2688 folder. '
          + 'Use the staged folder under tools\\Watch Dogs 2 Save Imports, then copy the game-id folder '
          + 'to Ubisoft Game Launcher\\savegames\\<your account id> after backing up your existing saves.');
      }
      const gameFolder = entry.segs[gameFolderIndex]!;
      gameFolders.add(gameFolder);
      staged.set(entry.source,
        `tools/Watch Dogs 2 Save Imports/${modName(destinationPath)}/${entry.segs.slice(gameFolderIndex).join('/')}`);
    }
    if (gameFolders.size !== 1) {
      return fatal('this archive mixes saved games for different Watch Dogs 2 versions (3619/2688). '
        + 'Install one version at a time.');
    }
    const destinations = [...staged.values()].map(lower);
    if (new Set(destinations).size !== destinations.length) {
      return fatal('this save archive contains duplicate slot files. Keep one file for each save slot.');
    }
    return {
      instructions: [...staged].map(([source, destination]) => ({ type: 'copy' as const, source, destination })),
    };
  }
  if (entries.some(e => /^(wd2_)?gamerprofile\.xml$/i.test(e.name))) {
    return fatal('this mod replaces your settings file, WD2_GamerProfile.xml, which lives in '
      + '"Documents\\My Games\\Watch_Dogs 2" and is rewritten by the game. Copy it there by hand '
      + '(back up yours first).');
  }

  const manager = entries.find(e => lower(e.name) === DISRUPT_MANAGER_EXE);
  if (manager) {
    const folder = parent(manager);
    return { instructions: entries.filter(e => inside(e, folder)).map(e => ({
      type: 'copy' as const, source: e.source,
      destination: 'Disrupt_Manager/' + e.segs.slice(manager.segs.length - 1).join('/'),
    })) };
  }
  if (entries.some(e => e.ext === 'sav') && !entries.some(e => PACKED.test(e.name))) {
    return fatal('these .sav files are not Watch Dogs 2 saves. Check the game selected for this download.');
  }
  const active = entries.filter(e => !e.segs.some(s => BACKUP_FOLDER.test(s)));
  if (!options.zip && active.some(e => lower(e.name) === 'info.xml')) {
    return fatal('the Disrupt Manager package requires Vortex ZIP support.');
  }
  const archives = await packages(active, destinationPath, options.zip);
  if (archives.size) return { instructions: [...archives].map(([source, destination]) => ({
    type: 'copy' as const, source, destination,
  })) };

  const root = await findGameRoot(entries, options.choose);
  if (root instanceof Error) return fatal(root.message);
  let placed: Map<string, string>;
  let unplaceable: string[] = [];
  if (root !== undefined) {
    placed = installGameRoot(entries, root);
  } else if (isTool(entries)) {
    const strip = commonRootLength(entries);
    const tool = modName(destinationPath);
    placed = new Map(entries.map(e => [e.source, `tools/${tool}/${e.segs.slice(strip).join('/')}`]));
  } else {
    ({ placed, unplaceable } = classify(entries, modName(destinationPath)));
  }

  // Extras next to a recognised mod (PFO 4's "Merging Guide/Lib files/*.xml") are dropped; only an
  // archive of nothing but such files is refused.
  if (!placed.size && options.confirmRoot && !entries.some(e => e.ext === 'nip')) {
    const fallback = active.filter(e => !isDoc(e) && !SCRIPT_EXTENSIONS.has(e.ext));
    if (fallback.length && await options.confirmRoot(fallback.map(e => e.source))) {
      placed = new Map(fallback.map(e => [e.source, e.segs.join('/')]));
    }
  }
  if (placed.size === 0 && unplaceable.length > 0) {
    const listed = unplaceable.slice(0, 5).join(', ') + (unplaceable.length > 5 ? `, and ${unplaceable.length - 5} more` : '');
    return fatal(`can't tell where these files go in the game's archives: ${listed}. `
      + 'Put them, with their archive folders, into data_win64\\RedirectorData (needs WD2 Redirector), '
      + 'or pack them into a patch with the WD2 patch tools.');
  }
  if (placed.size === 0) {
    if (entries.some(e => e.ext === 'nip')) {
      return fatal('this is an NVIDIA driver profile (.nip), not a game file. Import it with '
        + 'NVIDIA Profile Inspector ("Import profile").');
    }
    return fatal('nothing in the archive is a Watch Dogs 2 mod file.');
  }
  if (options.choose) await selectVariants(placed, options.choose);
  const result = toInstructions(placed);
  return result instanceof Error ? fatal(result.message) : result;
}

// --- deploy checks ---------------------------------------------------------------------------

interface DeployedFile { relPath: string; source: string }
interface Api {
  NAMESPACE?: string;
  translate?(key: string, options: object): string;
  getState(): any;
  sendNotification?(n: Record<string, unknown>): void;
  dismissNotification?(id: string): void;
}

const NOTIFY_REDIRECTOR = 'watchdogs2-redirector-missing';
const NOTIFY_MENU = 'watchdogs2-menu-includes';

export const legacyTypes = [
  ['root', 'Root Folder', '.'],
  ['mod', 'Patch Archive', 'data_win64'],
  ['package', 'Disrupt Manager Package', 'Disrupt_Manager/Watch Dogs 2'],
  ['script', 'ScriptHook Script', 'bin/ScriptHook/data/scripts'],
  ['redirectordata', 'Redirector Data', REDIRECTOR_DIR],
  ['loader', 'Disrupt Manager', 'Disrupt_Manager'],
  ['redirector', 'WD2 Redirector', 'bin'],
  ['binaries', 'Binaries', 'bin'],
] as const;

export function deployedPaths(deployment: unknown): string[] {
  return Object.entries((deployment ?? {}) as Record<string, DeployedFile[]>).flatMap(([type, files]) => {
    const folder = legacyTypes.find(([suffix]) => GAME_ID + '-' + suffix === type)?.[2];
    return (files ?? []).map(f => norm(folder && folder !== '.' ? folder + '/' + f.relPath : f.relPath));
  });
}

const norm = (p: string): string => p.replace(/\\/g, '/');

const openUrl = async (url: string): Promise<void> => {
  try {
    const { util } = await import('vortex-api');
    await (util as unknown as { opn(target: string): Promise<void> }).opn(url);
  } catch {
    // nothing to do: the notification still names the mod
  }
};

/** Trainer menu plugins no menu file mentions, so the trainer never loads them. */
export const unreferencedMenuScripts = (menuDir: string, scripts: string[]): string[] => {
  let sources: string[] = [];
  try {
    sources = fs.readdirSync(menuDir)
      .filter(f => extOf(f) === 'lua')
      .map(f => fs.readFileSync(path.join(menuDir, f), 'utf8').toLowerCase());
  } catch {
    return [];
  }
  return scripts.filter(script => {
    const needle = lower(script);
    return !sources.some(src => src.includes(`"${needle}"`) || src.includes(`'${needle}'`));
  });
};

/**
 * After a deploy: warns when loose files went to RedirectorData but WD2 Redirector isn't installed
 * (the game would never see them), and when a trainer menu plugin isn't included by any menu file.
 */
export async function checkDeployment(ctx: { profileId: string; deployment: unknown; api: unknown; redirectorActions?: unknown[] }): Promise<void> {
  const api = ctx.api as Api;
  const t = (key: string, replace?: object) => api.translate?.(key, { ns: api.NAMESPACE, replace }) ?? key;
  const state = api.getState();
  if (state?.persistent?.profiles?.[ctx.profileId]?.gameId !== GAME_ID) return;
  const gamePath: string | undefined = state?.settings?.gameMode?.discovered?.[GAME_ID]?.path;
  if (gamePath === undefined) return;

  const deployed = deployedPaths(ctx.deployment);
  const usesRedirector = deployed.some(p => lower(p).startsWith(`${lower(REDIRECTOR_DIR)}/`));
  if (usesRedirector && !fs.existsSync(path.join(gamePath, 'bin', 'wd2_redirector.asi'))) {
    api.sendNotification?.({
      id: NOTIFY_REDIRECTOR,
      type: 'warning',
      title: t('WD2 Redirector is needed'),
      message: t('Some mods are loose files in data_win64\\RedirectorData. The game only loads them with WD2 Redirector.'),
      actions: ctx.redirectorActions ?? [{ title: t('Get WD2 Redirector'), action: () => { void openUrl(REDIRECTOR_URL); } }],
    });
  } else {
    api.dismissNotification?.(NOTIFY_REDIRECTOR);
  }

  const menuPrefix = `${lower(TRAINER_MENU_DIR)}/`;
  const menuScripts = deployed
    .filter(p => lower(p).startsWith(menuPrefix) && !p.slice(menuPrefix.length).includes('/') && extOf(p) === 'lua')
    .map(p => p.slice(menuPrefix.length))
    .filter(f => lower(f) !== 'menu.lua');
  const missing = unreferencedMenuScripts(path.join(gamePath, ...TRAINER_MENU_DIR.split('/')), menuScripts);
  if (missing.length > 0) {
    api.sendNotification?.({
      id: NOTIFY_MENU,
      type: 'warning',
      title: t('Trainer menu scripts are not loaded'),
      message: t('Add to {{path}}: {{items}}', { path: TRAINER_MENU_DIR.replace(/\//g, '\\') + '\\menu.lua', items: missing.map(m => `include("${m}")`).join(' ') }),
    });
  } else {
    api.dismissNotification?.(NOTIFY_MENU);
  }
}
