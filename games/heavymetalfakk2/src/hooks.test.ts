import { describe, expect, it } from 'vitest';
import { installGameFolder, installPk3, modTag } from './hooks';

// Vortex installs into `<staging>\<mod id>.installing`; the mod id is the archive name.
const STAGING = 'C:\\Users\\me\\AppData\\Roaming\\Vortex\\heavymetalfakk2\\mods';
const pk3 = (files: string[], modId = 'Larger HUD and Menu-5-1-1-1713571474') =>
  installPk3(files, `${STAGING}\\${modId}.installing`, 'heavymetalfakk2');
const gameFolder = (files: string[]) => installGameFolder(files, 'C:/staging/mod', 'heavymetalfakk2');
const copies = (instructions: { type: string; source?: string; destination?: string }[]) =>
  instructions.filter(i => i.type === 'copy').map(i => [i.source, i.destination]);

// Archive shapes below are the real listings of files downloaded from nexusmods.com/heavymetalfakk2
// on 2026-11-18, unless a case says it is synthetic.
describe('modTag', () => {
  it('cuts the Nexus id, version and timestamp off the archive name', () => {
    expect(modTag(`${STAGING}\\Torn Suit-2-1-0-1669178456.installing`)).toBe('torn_suit');
    expect(modTag(`${STAGING}\\Larger HUD and Menu-5-1-1-1713571474.installing`)).toBe('larger_hud_and_menu');
    expect(modTag(`${STAGING}\\1920x1080-6-1-0-1720453462.installing`)).toBe('1920x1080');
  });

  it('keeps a manual archive name as it is, made file-name safe', () => {
    expect(modTag('C:/staging/My Skin (v2).installing')).toBe('my_skin_v2');
  });

  it('is empty when nothing usable is left', () => {
    expect(modTag('C:/staging/(!).installing')).toBe('');
  });
});

describe('installPk3', () => {
  // mods/5 file 30
  it('places a lone pk3 in fakk, tagged with the mod name', async () => {
    const { instructions } = await pk3(['z_0_kuzja.pk3']);
    expect(instructions).toEqual([
      { type: 'copy', source: 'z_0_kuzja.pk3', destination: 'z_0_kuzja.larger_hud_and_menu.pk3' },
      { type: 'setmodtype', value: 'fakk' },
    ]);
  });

  // mods/3 file 26
  it('drops screenshots and readmes', async () => {
    const { instructions } = await pk3(
      ['Lactating Statue.png', 'Lactating Statue.txt', 'wmilktits.pk3'],
      'Lactating Statue XDSX Reupload-3-1-0-1669266864',
    );
    expect(copies(instructions)).toEqual([['wmilktits.pk3', 'wmilktits.lactating_statue_xdsx_reupload.pk3']]);
  });

  // mods/2 file 22 (Torn Suit), as Vortex lists it: directory entries end with a separator
  it('ignores the empty skin-kit folders', async () => {
    const { instructions } = await pk3([
      'pics\\', 'bin\\', 'skins\\', 'skins\\models\\', 'skins\\models\\players\\',
      'skins\\models\\players\\newjulie\\', 'template\\', 'pak9.pk3', 'readme.txt',
    ], 'Torn Suit-2-1-0-1669178456');
    expect(copies(instructions)).toEqual([['pak9.pk3', 'pak9.torn_suit.pk3']]);
  });

  // mods/2 files 22 and 17: both ship pak9.pk3, but Torn Suit replaces other textures than Black
  // Outfit, so they must not collide in fakk/
  it('gives same-named paks of different mods different names', async () => {
    const torn = await pk3(['pak9.pk3'], 'Torn Suit-2-1-0-1669178456');
    const black = await pk3(['pak9.pk3'], 'Black Outfit-2-1-0-1669177936');
    expect(copies(torn.instructions)[0]![1]).toBe('pak9.torn_suit.pk3');
    expect(copies(black.instructions)[0]![1]).toBe('pak9.black_outfit.pk3');
  });

  // mods/4 files 27 and 28: the patch pak must still load after the main pak (alphabetical order)
  it('keeps the load order between paks', async () => {
    const main = await pk3(['z_newjulie.pk3'], 'New Topless Julie-4-1-0-1669267975');
    const patch = await pk3(['z_newjulie_patch.pk3'], 'New Topless Julie Patch-4-1-0-1669268006');
    const names = [copies(patch.instructions)[0]![1]!, copies(main.instructions)[0]![1]!];
    expect([...names].sort()).toEqual(['z_newjulie.new_topless_julie.pk3', 'z_newjulie_patch.new_topless_julie_patch.pk3']);
  });

  // mods/4 file 27 (7z)
  it('takes the model pk3 out of its material previews', async () => {
    const { instructions } = await pk3(
      ['material1.jpg', 'material2.jpg', 'material3.jpg', 'readme.txt', 'z_newjulie.pk3'],
      'New Topless Julie-4-1-0-1669267975',
    );
    expect(copies(instructions)).toEqual([['z_newjulie.pk3', 'z_newjulie.new_topless_julie.pk3']]);
  });

  // synthetic: wrapper folders, pk3 files at different depths
  it('flattens pk3 files from any folder depth', async () => {
    const { instructions } = await pk3(
      ['HD Menus\\pak_1920x1080.pk3', 'HD Menus\\extra\\z_fix.PK3', 'other\\c.pk3'],
      'HD Menus-6-1-0-1720453462',
    );
    expect(copies(instructions)).toEqual([
      ['HD Menus\\pak_1920x1080.pk3', 'pak_1920x1080.hd_menus.pk3'],
      ['HD Menus\\extra\\z_fix.PK3', 'z_fix.hd_menus.PK3'],
      ['other\\c.pk3', 'c.hd_menus.pk3'],
    ]);
  });

  // synthetic: no usable mod name, the pak keeps its own name
  it('keeps the original name without a mod tag', async () => {
    const { instructions } = await pk3(['pak9.pk3'], '(!)');
    expect(copies(instructions)).toEqual([['pak9.pk3', 'pak9.pk3']]);
  });

  // synthetic: mods/6 and mods/2 ship one variant per file; a combined archive must not pick one
  it('refuses same-name variants side by side', async () => {
    await expect(pk3(['1080p/pak_menu.pk3', '4K/PAK_MENU.pk3'])).rejects.toThrow(/several \.pk3 files with the same name/);
  });
});

describe('installGameFolder', () => {
  // mods/1 file 1 (REMASTERED main, 1.7 GB, not downloaded): root file names from its file
  // description, the paks from what it left in a local install. Layout unverified.
  it('keeps fakk and the sound files beside the exe', async () => {
    const { instructions } = await gameFolder(['alsoft.ini', 'dsound.dll', 'al32drv.prox', 'fakk/pak666.pk3', 'fakk/pak777.pk3']);
    expect(instructions).toEqual([
      { type: 'copy', source: 'alsoft.ini', destination: 'alsoft.ini' },
      { type: 'copy', source: 'dsound.dll', destination: 'dsound.dll' },
      { type: 'copy', source: 'al32drv.prox', destination: 'al32drv.prox' },
      { type: 'copy', source: 'fakk/pak666.pk3', destination: 'fakk/pak666.pk3' },
      { type: 'copy', source: 'fakk/pak777.pk3', destination: 'fakk/pak777.pk3' },
      { type: 'setmodtype', value: 'root' },
    ]);
  });

  // synthetic
  it('strips wrapper folders and drops what is outside the game root', async () => {
    const { instructions } = await gameFolder([
      'readme.txt',
      'docs/info.ini',
      'Heavy Metal - F.A.K.K.2\\FAKK\\pak666.pk3',
      'Heavy Metal - F.A.K.K.2\\FAKK\\autoexec.cfg',
      'Heavy Metal - F.A.K.K.2\\snddrivers\\a3d.dll',
      'Heavy Metal - F.A.K.K.2\\dsound.dll',
      'Heavy Metal - F.A.K.K.2\\setup.exe',
      'Heavy Metal - F.A.K.K.2\\screens\\1.png',
    ]);
    expect(copies(instructions)).toEqual([
      ['Heavy Metal - F.A.K.K.2\\FAKK\\pak666.pk3', 'fakk/pak666.pk3'],
      ['Heavy Metal - F.A.K.K.2\\FAKK\\autoexec.cfg', 'fakk/autoexec.cfg'],
      ['Heavy Metal - F.A.K.K.2\\snddrivers\\a3d.dll', 'snddrivers/a3d.dll'],
      ['Heavy Metal - F.A.K.K.2\\dsound.dll', 'dsound.dll'],
    ]);
  });

  // synthetic: the regression the review found in the declarative version (a shallower .ini kept
  // the wrapper, or dropped dsound.dll)
  it('anchors on the fakk folder, not on the shallowest config file', async () => {
    const { instructions } = await gameFolder(['config.ini', 'Remaster/dsound.dll', 'Remaster/fakk/p.pk3']);
    expect(copies(instructions)).toEqual([
      ['Remaster/dsound.dll', 'dsound.dll'],
      ['Remaster/fakk/p.pk3', 'fakk/p.pk3'],
    ]);
  });

  // synthetic: one modType for the whole mod, so a root-level pk3 goes to fakk/ by path
  it('moves a pk3 next to the root files into fakk', async () => {
    const { instructions } = await gameFolder(['Remaster/dsound.dll', 'Remaster/alsoft.ini', 'Remaster/pak666.pk3']);
    expect(instructions).toEqual([
      { type: 'copy', source: 'Remaster/dsound.dll', destination: 'dsound.dll' },
      { type: 'copy', source: 'Remaster/alsoft.ini', destination: 'alsoft.ini' },
      { type: 'copy', source: 'Remaster/pak666.pk3', destination: 'fakk/pak666.pk3' },
      { type: 'setmodtype', value: 'root' },
    ]);
  });

  it('keeps a gamex86.dll inside fakk in fakk', async () => {
    const { instructions } = await gameFolder(['fakk/gamex86.dll', 'fakk2.exe']);
    expect(copies(instructions)).toEqual([
      ['fakk/gamex86.dll', 'fakk/gamex86.dll'],
      ['fakk2.exe', 'fakk2.exe'],
    ]);
  });

  // synthetic
  it('takes a snddrivers folder alone as the game root', async () => {
    const { instructions } = await gameFolder(['EAX fix/snddrivers/a3d.dll', 'EAX fix/readme.txt']);
    expect(copies(instructions)).toEqual([['EAX fix/snddrivers/a3d.dll', 'snddrivers/a3d.dll']]);
  });

  // synthetic: REMASTERED ships Russian and English language packs as separate files
  it('refuses two game folders side by side', async () => {
    await expect(gameFolder(['English/fakk/a.pk3', 'Russian/fakk/a.pk3'])).rejects.toThrow(/several game folders/);
  });

  it('refuses an archive with nothing for the game folder', async () => {
    await expect(gameFolder(['fakk/', 'fakk/readme/'])).rejects.toThrow();
  });
});
