type Instruction =
  | { type: 'copy'; source: string; destination: string }
  | { type: 'setmodtype'; value: string };

const GAME = 'Heavy Metal: F.A.K.K. 2';

const isDirectory = (archivePath: string): boolean => /[\\/]$/.test(archivePath);
const segmentsOf = (archivePath: string): string[] => archivePath.split(/[\\/]/).filter(s => s.length > 0);
const baseName = (archivePath: string): string => segmentsOf(archivePath).pop() ?? archivePath;
const extOf = (name: string): string => {
  const dot = name.lastIndexOf('.');
  return dot === -1 ? '' : name.slice(dot + 1).toLowerCase();
};

/** Files the REMASTERED mod puts beside fakk2.exe (its file description), plus the exe itself. */
export const ROOT_FILE = /^(fakk2\.exe|dsound\.dll|alsoft\.ini|.+\.prox)$/i;

/** Folders of the game root that a game-folder archive may carry, kept with their contents. */
const ROOT_FOLDERS = new Set(['fakk', 'snddrivers']);

/** Loose files at the game root that are kept: libraries and configs next to the exe. */
const ROOT_EXTENSIONS = new Set(['dll', 'ini', 'prox']);

/**
 * A short, file-name-safe tag for the mod being installed, from Vortex's staging path
 * `<staging>/<mod id>.installing`. The mod id is the archive name, so the Nexus suffix
 * `-<modId>-<version>-<timestamp>` is cut: `Torn Suit-2-1-0-1669178456` -> `torn_suit`.
 * Empty when nothing usable is left.
 */
export const modTag = (destinationPath: string): string => {
  const folder = baseName(destinationPath).replace(/\.installing$/i, '');
  return folder
    .replace(/(-\d+)+$/, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 40)
    .replace(/_+$/, '');
};

/**
 * `<stem>.<tag>.pk3`. Several unrelated mods ship the same pak name (the Nude Skins Collection
 * files are all `pak9.pk3`), which Vortex reports as a file conflict even when they replace
 * different assets; the engine itself merges paks asset by asset. The tag goes after a dot so
 * paks keep their alphabetical (= load) order against each other: `.` sorts before letters,
 * digits and `_`, so `z_newjulie.<tag>.pk3` still loads before `z_newjulie_patch.<tag>.pk3`.
 */
const taggedName = (name: string, tag: string): string =>
  tag === '' ? name : `${name.slice(0, -'.pk3'.length)}.${tag}${name.slice(-'.pk3'.length)}`;

/**
 * Installs .pk3 archives into fakk/. id Tech 3 engines load only .pk3 files sitting directly in
 * the game folder (# unverified on FAKK2 itself: every Nexus mod ships them flat anyway),
 * so every .pk3 is placed there, whatever folders it came in, renamed to carry the mod's name
 * (see taggedName). Readmes, screenshots and the empty skin-kit folders some skins ship are
 * dropped.
 *
 * Refuses the archive, with a message, when two .pk3 files share a name (alternatives side by
 * side, e.g. `1080p/menu.pk3` + `4K/menu.pk3`): installing both would silently keep one.
 */
export async function installPk3(
  files: string[],
  destinationPath: string,
  _gameId: string,
): Promise<{ instructions: Instruction[] }> {
  const pk3Files = files.filter(file => !isDirectory(file) && extOf(baseName(file)) === 'pk3');

  const byName = new Map<string, string[]>();
  for (const file of pk3Files) {
    const name = baseName(file).toLowerCase();
    byName.set(name, [...(byName.get(name) ?? []), file]);
  }
  const variants = [...byName.values()].filter(list => list.length > 1);
  if (variants.length > 0) {
    throw new Error(
      `${GAME}: the archive has several .pk3 files with the same name `
      + `(${variants.map(list => list.join(' / ')).join('; ')}). They are alternatives: `
      + 'unpack it and install the one you want.',
    );
  }

  const tag = modTag(destinationPath);
  return {
    instructions: [
      // the fakk modType deploys to <game>/fakk, so the destination is a bare file name
      ...pk3Files.map(file => ({ type: 'copy' as const, source: file, destination: taggedName(baseName(file), tag) })),
      { type: 'setmodtype', value: 'fakk' },
    ],
  };
}

/**
 * The game-root folder inside the archive, as path segments: the folder holding `fakk/` or
 * `snddrivers/`, or,
 * without one, the folder holding a file that belongs beside the exe. Refuses archives with
 * several such folders (language variants side by side), since only one can be installed.
 */
const findGameRoot = (paths: string[][]): string[] => {
  const byFakk = new Map<string, string[]>();
  for (const segs of paths) {
    const idx = segs.slice(0, -1).findIndex(s => ROOT_FOLDERS.has(s.toLowerCase()));
    if (idx !== -1) byFakk.set(segs.slice(0, idx).join('/').toLowerCase(), segs.slice(0, idx));
  }
  const candidates = byFakk.size > 0
    ? byFakk
    : new Map(paths
        .filter(segs => ROOT_FILE.test(segs[segs.length - 1]!))
        .map(segs => [segs.slice(0, -1).join('/').toLowerCase(), segs.slice(0, -1)] as const));

  if (candidates.size > 1) {
    const names = [...candidates.values()].map(segs => (segs.length > 0 ? `${segs.join('/')}/` : '(archive root)'));
    throw new Error(
      `${GAME}: the archive has several game folders (${names.join(', ')}). `
      + 'Unpack it and install the one you want.',
    );
  }
  const root = [...candidates.values()][0];
  if (root === undefined) throw new Error(`${GAME}: no fakk folder and no game-root files in the archive.`);
  return root;
};

/**
 * Installs archives that mirror the game folder (REMASTERED: `fakk/` plus sound files beside
 * fakk2.exe), under any number of wrapper folders. Kept, relative to that game root:
 * `fakk/**` and `snddrivers/**` as they are, top-level .dll/.ini/.prox and fakk2.exe, and a
 * top-level .pk3 moved into fakk/ (the engine doesn't read pk3 from the root). Everything else
 * (readmes, screenshots, other folders, other .exe such as setup tools) is dropped.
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
    if (segs.length <= root.length || !rootKey.every((s, i) => segs[i]!.toLowerCase() === s)) continue;
    const rel = segs.slice(root.length);
    const top = rel[0]!.toLowerCase();
    let destination: string | undefined;
    if (rel.length > 1 && ROOT_FOLDERS.has(top)) {
      destination = [top, ...rel.slice(1)].join('/');
    } else if (rel.length === 1) {
      const ext = extOf(rel[0]!);
      if (ext === 'pk3') destination = `fakk/${rel[0]}`;
      else if (ROOT_EXTENSIONS.has(ext) || /^fakk2\.exe$/i.test(rel[0]!)) destination = rel[0];
    }
    if (destination !== undefined) copies.push({ type: 'copy', source: file, destination });
  }
  if (copies.length === 0) throw new Error(`${GAME}: nothing in the archive belongs in the game folder.`);

  return { instructions: [...copies, { type: 'setmodtype', value: 'root' }] };
}
