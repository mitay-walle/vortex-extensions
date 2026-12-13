type Instruction =
  | { type: 'copy'; source: string; destination: string }
  | { type: 'setmodtype'; value: string };

const GAME = "American McGee's Alice";

const isDirectory = (archivePath: string): boolean => /[\\/]$/.test(archivePath);
const segmentsOf = (archivePath: string): string[] => archivePath.split(/[\\/]/).filter(s => s.length > 0);
const baseName = (archivePath: string): string => segmentsOf(archivePath).pop() ?? archivePath;
const extOf = (name: string): string => {
  const dot = name.lastIndexOf('.');
  return dot === -1 ? '' : name.slice(dot + 1).toLowerCase();
};

/**
 * Known files that only ever sit beside alice.exe, by name: the exe, VorpalFix (winmm.dll +
 * VorpalFix.ini, #1 file 68), the HD mod's audio/renderer fixes (dinput.dll + dinput.ini +
 * opengl32.dll, #1 file 70), the co-op mod's xinput1_3.dll (#20), ReShade's own files, ASI plugins.
 * Keep this in sync with the game-folder `when` in game.yaml.
 */
export const KNOWN_ROOT_FILE =
  /^(alice\.exe|winmm\.dll|vorpalfix\.ini|dinput\.dll|dinput\.ini|opengl32\.dll|xinput1_3\.dll|dsound\.dll|reshade\.ini|reshadepreset\.ini|.+\.asi)$/i;

/**
 * Any library or config. Marks the game root only when no KNOWN_ROOT_FILE is in the archive;
 * game.yaml lets such an archive reach this hook only when it has no .pk3 and no asset folders
 * (a lone ReShade preset like #9's `Retro_Fix`, whose file name is # unverified).
 */
const GENERIC_ROOT_FILE = /\.(dll|asi|ini)$/i;

/** Folders of the game root (the folder holding alice.exe) kept with their contents. */
const ROOT_FOLDERS = new Set(['base', 'snddrivers', 'reshade-shaders']);

/**
 * Loose files at the game root that are kept: libraries, configs, alice.exe, and the co-op mod's
 * launcher scripts and icon (.bat/.ps1/.ico: from its GitHub release kanaj5/alice-coop-, the Nexus
 * archive's layout is # unverified). Everything else there (readmes, pdfs, screenshots, other
 * .exe such as setup tools) is dropped.
 */
const ROOT_EXTENSIONS = new Set(['dll', 'asi', 'ini', 'bat', 'ps1', 'ico']);

/** Files that belong in base/ by extension, wherever they sit: the engine only reads them there. */
const BASE_EXTENSIONS = new Set(['pk3', 'cfg', 'urc']);

/**
 * Folders that belong in base/ (unpacked pak contents and the remaster's menu/locale folders),
 * kept from that folder onward. The vanilla pak top folders, read from the local install's
 * pak0..pak8.pk3, plus INT/ and loc/ from the remaster's base/ and save/ from the 2000 game's.
 * Keep this in sync with the base-files installer in game.yaml.
 */
export const ASSET_FOLDERS = new Set([
  'ai', 'cams', 'configs', 'dialog', 'fonts', 'gfx', 'global', 'maps', 'models', 'pics', 'scripts',
  'sound', 'sprites', 'textures', 'ui', 'video', 'int', 'loc', 'save',
]);

/**
 * Where a file goes inside base/, or undefined if it doesn't belong there. A file under one of the
 * ASSET_FOLDERS keeps the path from that folder (`loc/DEU/base_g_VorpalFix.pk3`, `models/...`);
 * otherwise a .pk3/.cfg/.urc is placed by its bare name (the engine loads .pk3 only directly in
 * base/, so wrapper folders must go).
 */
const baseDestination = (segs: string[]): string | undefined => {
  const folder = segs.slice(0, -1).findIndex(s => ASSET_FOLDERS.has(s.toLowerCase()));
  if (folder !== -1) return segs.slice(folder).join('/');
  const name = segs[segs.length - 1]!;
  return BASE_EXTENSIONS.has(extOf(name)) ? name : undefined;
};

/**
 * Installs .pk3 archives into base/: every .pk3, whatever folders it came in, by its own name,
 * plus what else belongs in base/ (see baseDestination): .cfg and .urc files, asset folders,
 * loc/<LANG>/. Readmes, screenshots and pdfs are dropped.
 *
 * Refuses the archive, with a message, when two files would land on the same path
 * (alternatives side by side, e.g. `1080p/menu.pk3` + `4K/menu.pk3`): installing both would
 * silently keep one.
 */
export async function installPk3(
  files: string[],
  _destinationPath: string,
  _gameId: string,
): Promise<{ instructions: Instruction[] }> {
  const placed = files
    .filter(file => !isDirectory(file))
    .map(file => ({ file, destination: baseDestination(segmentsOf(file)) }))
    .filter((p): p is { file: string; destination: string } => p.destination !== undefined);

  const byDestination = new Map<string, string[]>();
  for (const { file, destination } of placed) {
    const key = destination.toLowerCase();
    byDestination.set(key, [...(byDestination.get(key) ?? []), file]);
  }
  const variants = [...byDestination.values()].filter(list => list.length > 1);
  if (variants.length > 0) {
    throw new Error(
      `${GAME}: the archive has several files that would install to the same place `
      + `(${variants.map(list => list.join(' / ')).join('; ')}). They are alternatives: `
      + 'unpack it and install the one you want.',
    );
  }

  return {
    instructions: [
      // the base modType deploys to <game>/base, so the destination is relative to it
      ...placed.map(({ file, destination }) => ({ type: 'copy' as const, source: file, destination })),
      { type: 'setmodtype', value: 'base' },
    ],
  };
}

const folderCandidates = (paths: string[][], marker: RegExp): Map<string, string[]> =>
  new Map(paths
    .filter(segs => marker.test(segs[segs.length - 1]!))
    .map(segs => [segs.slice(0, -1).join('/').toLowerCase(), segs.slice(0, -1)] as const));

/**
 * The game-root folder inside the archive, as path segments: the folder holding `base/`,
 * `SndDrivers/` or `reshade-shaders/`; without one, the folder holding a KNOWN_ROOT_FILE; without
 * that, the folder holding any .dll/.asi/.ini. Refuses archives with several such folders
 * (variants side by side), since only one can be installed.
 */
const findGameRoot = (paths: string[][]): string[] => {
  const byFolder = new Map<string, string[]>();
  for (const segs of paths) {
    const idx = segs.slice(0, -1).findIndex(s => ROOT_FOLDERS.has(s.toLowerCase()));
    if (idx !== -1) byFolder.set(segs.slice(0, idx).join('/').toLowerCase(), segs.slice(0, idx));
  }
  let candidates = byFolder;
  if (candidates.size === 0) candidates = folderCandidates(paths, KNOWN_ROOT_FILE);
  if (candidates.size === 0) candidates = folderCandidates(paths, GENERIC_ROOT_FILE);

  if (candidates.size > 1) {
    const names = [...candidates.values()].map(segs => (segs.length > 0 ? `${segs.join('/')}/` : '(archive root)'));
    throw new Error(
      `${GAME}: the archive has several game folders (${names.join(', ')}). `
      + 'Unpack it and install the one you want.',
    );
  }
  const root = [...candidates.values()][0];
  if (root === undefined) throw new Error(`${GAME}: no base folder and no files for the alice.exe folder in the archive.`);
  return root;
};

/**
 * Installs archives that mirror the game folder (the folder holding alice.exe): VorpalFix-style
 * packs (`Base/` plus winmm.dll + VorpalFix.ini), audio/renderer fixes (`SndDrivers/`,
 * dinput.dll, opengl32.dll), the co-op mod (xinput1_3.dll + launcher scripts + a .pk3), ReShade
 * presets, all under any number of wrapper folders. Kept, relative to that game root:
 * `base/**`, `SndDrivers/**` and `reshade-shaders/**` as they are, top-level files with an
 * extension from ROOT_EXTENSIONS plus alice.exe. Anywhere else in the archive, inside the root or
 * not, files that belong in base/ (baseDestination: .pk3, .cfg, .urc, asset folders) go to base/.
 * Everything else (readmes, pdfs, screenshots, other folders) is dropped.
 *
 * Folder names are written in lower case (`base/`, `snddrivers/`): Windows doesn't care, and it
 * matches the 2000 CD's `base`. On a case-sensitive filesystem (Linux/Wine) that would create a
 * second folder beside the remaster's `Base/` (# unverified how Wine resolves it).
 */
export async function installGameFolder(
  files: string[],
  _destinationPath: string,
  _gameId: string,
): Promise<{ instructions: Instruction[] }> {
  const entries = files.filter(file => !isDirectory(file)).map(file => ({ file, segs: segmentsOf(file) }));
  const root = findGameRoot(entries.map(e => e.segs));
  const rootKey = root.map(s => s.toLowerCase());

  const copies: Instruction[] = [];
  for (const { file, segs } of entries) {
    const inRoot = segs.length > root.length && rootKey.every((s, i) => segs[i]!.toLowerCase() === s);
    const rel = inRoot ? segs.slice(root.length) : segs;
    const top = rel[0]!.toLowerCase();
    let destination: string | undefined;
    if (inRoot && rel.length > 1 && ROOT_FOLDERS.has(top)) {
      destination = [top, ...rel.slice(1)].join('/');
    } else if (inRoot && rel.length === 1 && (ROOT_EXTENSIONS.has(extOf(rel[0]!)) || /^alice\.exe$/i.test(rel[0]!))) {
      destination = rel[0];
    } else {
      const inBase = baseDestination(rel);
      if (inBase !== undefined) destination = `base/${inBase}`;
    }
    if (destination !== undefined) copies.push({ type: 'copy', source: file, destination });
  }
  if (copies.length === 0) throw new Error(`${GAME}: nothing in the archive belongs in the game folder.`);

  return { instructions: [...copies, { type: 'setmodtype', value: 'root' }] };
}
