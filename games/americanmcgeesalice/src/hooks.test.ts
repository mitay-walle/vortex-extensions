import { describe, expect, it } from 'vitest';
import { installGameFolder, installPk3 } from './hooks';

const pk3 = (files: string[]) => installPk3(files, 'C:/staging/mod', 'americanmcgeesalice');
const gameFolder = (files: string[]) => installGameFolder(files, 'C:/staging/mod', 'americanmcgeesalice');
const copies = (instructions: { type: string; source?: string; destination?: string }[]) =>
  instructions.filter(i => i.type === 'copy').map(i => [i.source, i.destination]);

// Archive shapes below are the real listings of files downloaded from
// nexusmods.com/americanmcgeesalice on 2026-11-18, unless a case says it is synthetic.
describe('installPk3', () => {
  // mods/10 file 60
  it('places a lone pk3 in base', async () => {
    const { instructions } = await pk3(['zInfinityGod.pk3']);
    expect(instructions).toEqual([
      { type: 'copy', source: 'zInfinityGod.pk3', destination: 'zInfinityGod.pk3' },
      { type: 'setmodtype', value: 'base' },
    ]);
  });

  // mods/1 file 6 (French language pack)
  it('drops the readme', async () => {
    const { instructions } = await pk3(['zzpak6_modfrench.pk3', 'Readme.txt']);
    expect(copies(instructions)).toEqual([['zzpak6_modfrench.pk3', 'zzpak6_modfrench.pk3']]);
  });

  // mods/1 file 32 (Intro with Simple menu)
  it('drops the pdf readme', async () => {
    const { instructions } = await pk3(['pak12Intro.pk3', 'ReadMe.pdf']);
    expect(copies(instructions)).toEqual([['pak12Intro.pk3', 'pak12Intro.pk3']]);
  });

  // synthetic: wrapper folders, pk3 files at different depths (DualSense Icons ships a
  // "Steam Assets" folder of artwork next to its files)
  it('flattens pk3 files from any folder depth', async () => {
    const { instructions } = await pk3([
      'DualSense\\zzz_dualsense.pk3',
      'DualSense\\extra\\zzz_fix.pk3',
      'Steam Assets\\cover.png',
    ]);
    expect(copies(instructions)).toEqual([
      ['DualSense\\zzz_dualsense.pk3', 'zzz_dualsense.pk3'],
      ['DualSense\\extra\\zzz_fix.pk3', 'zzz_fix.pk3'],
    ]);
  });

  // synthetic: VorpalFix's per-language paks without the Base/ folder around them
  it('keeps loc/<LANG>/ for per-language paks', async () => {
    const { instructions } = await pk3(['Fix/loc/DEU/base_g_fix.pk3', 'Fix/loc/INT/base_e_fix.pk3', 'Fix/zfix.pk3']);
    expect(copies(instructions)).toEqual([
      ['Fix/loc/DEU/base_g_fix.pk3', 'loc/DEU/base_g_fix.pk3'],
      ['Fix/loc/INT/base_e_fix.pk3', 'loc/INT/base_e_fix.pk3'],
      ['Fix/zfix.pk3', 'zfix.pk3'],
    ]);
  });

  // synthetic: the HD mod's pages tell users to copy its config files into base too
  it('keeps a config shipped with the pk3', async () => {
    const { instructions } = await pk3(['HD/zzpak5_modHD.pk3', 'HD/autoexec.cfg', 'HD/README.txt']);
    expect(copies(instructions)).toEqual([
      ['HD/zzpak5_modHD.pk3', 'zzpak5_modHD.pk3'],
      ['HD/autoexec.cfg', 'autoexec.cfg'],
    ]);
  });

  // synthetic: what the Vorpal pack keeps in Base/, repacked without the Base/ folder
  it('keeps menu files and asset folders that come with the pk3', async () => {
    const { instructions } = await pk3([
      'Menus/zzpak_menu.pk3', 'Menus/INT/legalplate.tga', 'Menus/INT/main2.urc', 'Menus/title.urc',
      'Menus/title_bg.tga', 'Menus/readme.txt',
    ]);
    expect(copies(instructions)).toEqual([
      ['Menus/zzpak_menu.pk3', 'zzpak_menu.pk3'],
      ['Menus/INT/legalplate.tga', 'INT/legalplate.tga'],
      ['Menus/INT/main2.urc', 'INT/main2.urc'],
      ['Menus/title.urc', 'title.urc'],
    ]);
  });

  // synthetic, from the review: a docs .ini in another folder must not cost the mod its pk3
  // (game.yaml sends this archive to pk3, which drops the .ini)
  it('drops a docs ini and keeps the pk3', async () => {
    const { instructions } = await pk3(['Mod/zfoo.pk3', 'Mod/Docs/settings.ini', 'Mod/Docs/readme.txt']);
    expect(copies(instructions)).toEqual([['Mod/zfoo.pk3', 'zfoo.pk3']]);
  });

  // synthetic: a combined archive of alternatives must not pick one silently
  it('refuses same-name variants side by side', async () => {
    await expect(pk3(['1080p/zzpak_menu.pk3', '4K/ZZPAK_MENU.pk3'])).rejects.toThrow(/install to the same place/);
  });
});

describe('installGameFolder', () => {
  // mods/1 file 68 (Vorpal Fix and HD Menus 4.1.0), as Vortex lists it: directories end with a separator
  it('installs the Vorpal pack: Base plus VorpalFix beside the exe', async () => {
    const { instructions } = await gameFolder([
      '00 Vorpal Pack\\Base\\',
      '00 Vorpal Pack\\Base\\INT\\',
      '00 Vorpal Pack\\Base\\INT\\legalplate.tga',
      '00 Vorpal Pack\\Base\\loc\\DEU\\base_g_VorpalFix.pk3',
      '00 Vorpal Pack\\Base\\loc\\ESN\\base_s_VorpalFix.pk3',
      '00 Vorpal Pack\\Base\\loc\\FRA\\base_f_VorpalFix.pk3',
      '00 Vorpal Pack\\Base\\loc\\INT\\base_e_VorpalFix.pk3',
      '00 Vorpal Pack\\Base\\pak6_VorpalFix.pk3',
      '00 Vorpal Pack\\Base\\pak7_VorpalFix_menu.pk3',
      '00 Vorpal Pack\\Base\\title_bg.tga',
      '00 Vorpal Pack\\Base\\zzpak11_Modfont.pk3',
      '00 Vorpal Pack\\VorpalFix.ini',
      '00 Vorpal Pack\\winmm.dll',
    ]);
    expect(instructions).toEqual([
      { type: 'copy', source: '00 Vorpal Pack\\Base\\INT\\legalplate.tga', destination: 'base/INT/legalplate.tga' },
      { type: 'copy', source: '00 Vorpal Pack\\Base\\loc\\DEU\\base_g_VorpalFix.pk3', destination: 'base/loc/DEU/base_g_VorpalFix.pk3' },
      { type: 'copy', source: '00 Vorpal Pack\\Base\\loc\\ESN\\base_s_VorpalFix.pk3', destination: 'base/loc/ESN/base_s_VorpalFix.pk3' },
      { type: 'copy', source: '00 Vorpal Pack\\Base\\loc\\FRA\\base_f_VorpalFix.pk3', destination: 'base/loc/FRA/base_f_VorpalFix.pk3' },
      { type: 'copy', source: '00 Vorpal Pack\\Base\\loc\\INT\\base_e_VorpalFix.pk3', destination: 'base/loc/INT/base_e_VorpalFix.pk3' },
      { type: 'copy', source: '00 Vorpal Pack\\Base\\pak6_VorpalFix.pk3', destination: 'base/pak6_VorpalFix.pk3' },
      { type: 'copy', source: '00 Vorpal Pack\\Base\\pak7_VorpalFix_menu.pk3', destination: 'base/pak7_VorpalFix_menu.pk3' },
      { type: 'copy', source: '00 Vorpal Pack\\Base\\title_bg.tga', destination: 'base/title_bg.tga' },
      { type: 'copy', source: '00 Vorpal Pack\\Base\\zzpak11_Modfont.pk3', destination: 'base/zzpak11_Modfont.pk3' },
      { type: 'copy', source: '00 Vorpal Pack\\VorpalFix.ini', destination: 'VorpalFix.ini' },
      { type: 'copy', source: '00 Vorpal Pack\\winmm.dll', destination: 'winmm.dll' },
      { type: 'setmodtype', value: 'root' },
    ]);
  });

  // mods/1 file 70 (Alice Audio Files)
  it('installs SndDrivers and the renderer/input DLLs beside the exe', async () => {
    const { instructions } = await gameFolder([
      'SndDrivers\\lowpass.flt', 'SndDrivers\\mp3dec.asi', 'SndDrivers\\mss32.dll', 'SndDrivers\\mssa3d.m3d',
      'SndDrivers\\mssa3d2.m3d', 'SndDrivers\\mssdolby.m3d', 'SndDrivers\\msseax.m3d', 'SndDrivers\\msseax2.m3d',
      'SndDrivers\\mssfast.m3d', 'SndDrivers\\reverb3.flt',
      'dinput.dll', 'dinput.ini', 'Readme.txt', 'opengl32.dll',
    ]);
    expect(copies(instructions)).toEqual([
      ['SndDrivers\\lowpass.flt', 'snddrivers/lowpass.flt'],
      ['SndDrivers\\mp3dec.asi', 'snddrivers/mp3dec.asi'],
      ['SndDrivers\\mss32.dll', 'snddrivers/mss32.dll'],
      ['SndDrivers\\mssa3d.m3d', 'snddrivers/mssa3d.m3d'],
      ['SndDrivers\\mssa3d2.m3d', 'snddrivers/mssa3d2.m3d'],
      ['SndDrivers\\mssdolby.m3d', 'snddrivers/mssdolby.m3d'],
      ['SndDrivers\\msseax.m3d', 'snddrivers/msseax.m3d'],
      ['SndDrivers\\msseax2.m3d', 'snddrivers/msseax2.m3d'],
      ['SndDrivers\\mssfast.m3d', 'snddrivers/mssfast.m3d'],
      ['SndDrivers\\reverb3.flt', 'snddrivers/reverb3.flt'],
      ['dinput.dll', 'dinput.dll'],
      ['dinput.ini', 'dinput.ini'],
      ['opengl32.dll', 'opengl32.dll'],
    ]);
  });

  // mods/20 file 76 (co-op): file names from its GitHub release kanaj5/alice-coop- Alice1-v0.4.0-alpha,
  // the Nexus archive's own layout is unverified
  it('installs the co-op launcher beside the exe and its pk3 into base', async () => {
    const { instructions } = await gameFolder([
      'Alice-Coop-Launcher.ps1', 'Alice-Coop.bat', 'Alice-Coop.ico', 'Crear-Acceso-Directo.bat',
      'xinput1_3.dll', 'zzz_coop_aliceb.pk3',
    ]);
    expect(instructions).toEqual([
      { type: 'copy', source: 'Alice-Coop-Launcher.ps1', destination: 'Alice-Coop-Launcher.ps1' },
      { type: 'copy', source: 'Alice-Coop.bat', destination: 'Alice-Coop.bat' },
      { type: 'copy', source: 'Alice-Coop.ico', destination: 'Alice-Coop.ico' },
      { type: 'copy', source: 'Crear-Acceso-Directo.bat', destination: 'Crear-Acceso-Directo.bat' },
      { type: 'copy', source: 'xinput1_3.dll', destination: 'xinput1_3.dll' },
      { type: 'copy', source: 'zzz_coop_aliceb.pk3', destination: 'base/zzz_coop_aliceb.pk3' },
      { type: 'setmodtype', value: 'root' },
    ]);
  });

  // synthetic: mods/9 ReShade preset, a lone .ini "into the folder where alice.exe is located"
  it('puts a ReShade preset beside the exe', async () => {
    const { instructions } = await gameFolder(['Alice ReShade/Retro_Fix.ini']);
    expect(copies(instructions)).toEqual([['Alice ReShade/Retro_Fix.ini', 'Retro_Fix.ini']]);
  });

  // synthetic: a full ReShade install like the one in the local game folder
  it('keeps reshade-shaders with its preset and dll', async () => {
    const { instructions } = await gameFolder([
      'bin/opengl32.dll', 'bin/ReShade.ini', 'bin/ReShadePreset.ini',
      'bin/reshade-shaders/Shaders/CRT.fx', 'bin/reshade-shaders/Textures/mask.png', 'preview.jpg',
    ]);
    expect(copies(instructions)).toEqual([
      ['bin/opengl32.dll', 'opengl32.dll'],
      ['bin/ReShade.ini', 'ReShade.ini'],
      ['bin/ReShadePreset.ini', 'ReShadePreset.ini'],
      ['bin/reshade-shaders/Shaders/CRT.fx', 'reshade-shaders/Shaders/CRT.fx'],
      ['bin/reshade-shaders/Textures/mask.png', 'reshade-shaders/Textures/mask.png'],
    ]);
  });

  // synthetic: the 2000 CD layout, wrapper folder plus a config next to the exe
  it('strips wrapper folders, moves a root config into base and drops the rest', async () => {
    const { instructions } = await gameFolder([
      'readme.txt',
      "American McGee's Alice\\base\\zzpak5_modHD.pk3",
      "American McGee's Alice\\base\\autoexec.cfg",
      "American McGee's Alice\\alice.exe",
      "American McGee's Alice\\config.cfg",
      "American McGee's Alice\\screens\\1.png",
    ]);
    expect(copies(instructions)).toEqual([
      ["American McGee's Alice\\base\\zzpak5_modHD.pk3", 'base/zzpak5_modHD.pk3'],
      ["American McGee's Alice\\base\\autoexec.cfg", 'base/autoexec.cfg'],
      ["American McGee's Alice\\alice.exe", 'alice.exe'],
      ["American McGee's Alice\\config.cfg", 'base/config.cfg'],
    ]);
  });

  // synthetic: a shallower stray .ini must not become the game root when a base folder exists
  it('anchors on the base folder, not on the shallowest config file', async () => {
    const { instructions } = await gameFolder(['desktop.ini', 'Mod/winmm.dll', 'Mod/Base/p.pk3']);
    expect(copies(instructions)).toEqual([
      ['Mod/winmm.dll', 'winmm.dll'],
      ['Mod/Base/p.pk3', 'base/p.pk3'],
    ]);
  });

  // synthetic: known root files win over a stray ini; a pk3 outside the game root still goes to base
  it('anchors on known root files and sends a pk3 outside the root to base', async () => {
    const { instructions } = await gameFolder([
      'Fix/winmm.dll', 'Fix/VorpalFix.ini', 'Docs/settings.ini', 'Extras/zfoo.pk3', 'Extras/shot.png',
    ]);
    expect(copies(instructions)).toEqual([
      ['Fix/winmm.dll', 'winmm.dll'],
      ['Fix/VorpalFix.ini', 'VorpalFix.ini'],
      ['Extras/zfoo.pk3', 'base/zfoo.pk3'],
    ]);
  });

  // synthetic: a setup exe beside the root files is not copied into the game folder
  it('keeps alice.exe but drops other executables', async () => {
    const { instructions } = await gameFolder(['alice.exe', 'setup.exe', 'winmm.dll']);
    expect(copies(instructions)).toEqual([['alice.exe', 'alice.exe'], ['winmm.dll', 'winmm.dll']]);
  });

  // synthetic: an HD bundle with option folders must not be merged into one install
  it('refuses two game folders side by side', async () => {
    await expect(gameFolder(['Original 2000/base/a.pk3', 'Vorpal Fix/Base/a.pk3'])).rejects.toThrow(/several game folders/);
  });

  it('refuses an archive with nothing for the game folder', async () => {
    await expect(gameFolder(['base/', 'base/readme/'])).rejects.toThrow();
  });
});
