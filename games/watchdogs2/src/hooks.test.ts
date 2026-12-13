import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { describe, expect, it } from 'vitest';
import { checkDeployment, installWatchDogs2, unreferencedMenuScripts } from './hooks';

type Instr = { type: string; source?: string; destination?: string; value?: string };

const install = (files: string[], mod = 'Some Mod') =>
  installWatchDogs2(files, `C:\\staging\\${mod}.installing`, 'watchdogs2');
const copies = (instructions: Instr[]) =>
  instructions.filter(i => i.type === 'copy').map(i => [i.source, i.destination]);
const destinations = (instructions: Instr[]) =>
  instructions.filter(i => i.type === 'copy').map(i => i.destination);
const errorOf = (instructions: Instr[]) => instructions.find(i => i.type === 'error');

// Shapes are the real file lists (public manifests on mod-file-manifests.nexusmods.com, 2026-11-18)
// of nexusmods.com/watchdogs2 mods, trimmed where noted, unless a case says it is synthetic.
describe('packed patches', () => {
  // mods/357 The Foggy City
  it('puts a bare patch3 pair into data_win64', async () => {
    const { instructions } = await install(['patch3.dat', 'patch3.fat']);
    expect(copies(instructions)).toEqual([
      ['patch3.dat', 'data_win64/patch3.dat'],
      ['patch3.fat', 'data_win64/patch3.fat'],
    ]);
  });

  // mods/4 Police and Faction Overhaul 5.0 (1753 files, trimmed): the loose "for merging" copy and
  // the merging guide's xml files are the same mod, not more files to install
  it('keeps only the packed patch when a loose copy for merging comes with it', async () => {
    const { instructions } = await install([
      'How To Install.txt',
      'Main Mod (Extract contents in your data_win64 folder)\\patch3.dat',
      'Main Mod (Extract contents in your data_win64 folder)\\patch3.fat',
      'Merging with other mods\\Merging (Loose files if you want to merge with other mods)\\generated\\databases\\generic\\animalconfig.lib',
      'Merging with other mods\\Merging Guide\\Lib files\\animalconfig\\AI.OPD_Dog.xml',
    ]);
    expect(destinations(instructions)).toEqual(['data_win64/patch3.dat', 'data_win64/patch3.fat']);
  });

  // mods/365 VW Touareg (89 files, trimmed)
  it('drops the unpacked patch folder next to the packed one', async () => {
    const { instructions } = await install([
      'patch\\graphics\\_materials\\custom\\dff_25f8c1e20ee9\\m001_dff_m000.material.bin',
      'patch3.dat', 'patch3.fat',
    ]);
    expect(destinations(instructions)).toEqual(['data_win64/patch3.dat', 'data_win64/patch3.fat']);
  });

  // synthetic, from mods/64's file names ("ULTIMATE 6 in 1" / "5 in 1" combos as separate folders)
  it('refuses two patch3 variants in one archive', async () => {
    const { instructions } = await install(['6 in 1\\patch3.dat', '6 in 1\\patch3.fat', '5 in 1\\patch3.dat', '5 in 1\\patch3.fat']);
    expect(errorOf(instructions)?.value).toBe('fatal');
    expect(errorOf(instructions)?.source).toMatch(/alternatives/);
  });
});

describe('game-folder archives', () => {
  // mods/82 WATCH_DOGS 2 Extended 2.5.0.0
  it('installs WD2E with its config files in the game root', async () => {
    const { instructions } = await install(['WD2E_Config.txt', 'WD2E_SkillConfig.txt', 'data_win64\\patch3.dat', 'data_win64\\patch3.fat']);
    expect(destinations(instructions)).toEqual([
      'WD2E_Config.txt', 'WD2E_SkillConfig.txt', 'data_win64/patch3.dat', 'data_win64/patch3.fat',
    ]);
  });

  // mods/406 ctOS Overclocked (21 files, trimmed)
  it('takes bin and data_win64 out of the wrapper folder', async () => {
    const { instructions } = await install([
      'ctOS Overclocked\\README.txt',
      'ctOS Overclocked\\WD2E_Config.txt',
      'ctOS Overclocked\\bin\\ReShade.ini',
      'ctOS Overclocked\\bin\\ScriptHook\\data\\scripts\\trainer\\main.lua',
      'ctOS Overclocked\\bin\\dxgi.dll',
      'ctOS Overclocked\\bin\\reshade-shaders\\Shaders\\Deband.fx',
      'ctOS Overclocked\\data_win64\\patch3.dat',
      'ctOS Overclocked\\data_win64\\patch3.fat',
    ]);
    expect(destinations(instructions)).toEqual([
      'WD2E_Config.txt', 'bin/ReShade.ini', 'bin/ScriptHook/data/scripts/trainer/main.lua', 'bin/dxgi.dll',
      'bin/reshade-shaders/Shaders/Deband.fx', 'data_win64/patch3.dat', 'data_win64/patch3.fat',
    ]);
  });

  // mods/392 DedSec Crew V1.2: an installer script beside `files/`
  it('drops the installer scripts around the game folder', async () => {
    const { instructions } = await install([
      'DedSec Crew\\DedSecCrew.ps1',
      'DedSec Crew\\Install DedSec Crew.bat',
      'DedSec Crew\\README.txt',
      'DedSec Crew\\files.sha256',
      'DedSec Crew\\files\\bin\\ScriptHook\\data\\scripts\\dedseccrew\\main.lua',
      'DedSec Crew\\files\\bin\\ScriptHook\\data\\scripts\\dedseccrew\\manifest.json',
      'DedSec Crew\\files\\data_win64\\patch3.dat',
      'DedSec Crew\\files\\data_win64\\patch3.fat',
    ]);
    expect(destinations(instructions)).toEqual([
      'bin/ScriptHook/data/scripts/dedseccrew/main.lua',
      'bin/ScriptHook/data/scripts/dedseccrew/manifest.json',
      'data_win64/patch3.dat', 'data_win64/patch3.fat',
    ]);
  });

  // mods/404 Gun Takedowns (512 files, trimmed): option A next to the vanilla backup and option B
  it('installs the drop-in option, not the stock backup or the script option', async () => {
    const { instructions } = await install([
      'WD2_Legion_Gun_Takedowns\\A_drop_in\\README.txt',
      'WD2_Legion_Gun_Takedowns\\A_drop_in\\game\\data_win64\\patch2.dat',
      'WD2_Legion_Gun_Takedowns\\A_drop_in\\game\\data_win64\\patch2.fat',
      'WD2_Legion_Gun_Takedowns\\A_drop_in\\restore_stock\\data_win64\\patch2.fat',
      'WD2_Legion_Gun_Takedowns\\B_script\\1 - install mod.bat',
      'WD2_Legion_Gun_Takedowns\\B_script\\mod\\animations\\takedown\\legion\\f00-000-00_disorient-takedown-kicktoknee_fnpc_180b_norm_nowep.mab',
    ]);
    expect(copies(instructions)).toEqual([
      ['WD2_Legion_Gun_Takedowns\\A_drop_in\\game\\data_win64\\patch2.dat', 'data_win64/patch2.dat'],
      ['WD2_Legion_Gun_Takedowns\\A_drop_in\\game\\data_win64\\patch2.fat', 'data_win64/patch2.fat'],
    ]);
  });

  // mods/374 French WD2E: data_win64/save/ is the vanilla backup, main_french.loc an extra
  it('skips the backup folder inside data_win64', async () => {
    const { instructions } = await install([
      'WD2E_FR_2.5.0.0_install\\LISEZMOI.txt',
      'WD2E_FR_2.5.0.0_install\\data_win64\\patch3.dat',
      'WD2E_FR_2.5.0.0_install\\data_win64\\patch3.fat',
      'WD2E_FR_2.5.0.0_install\\data_win64\\save\\patch3.dat',
      'WD2E_FR_2.5.0.0_install\\data_win64\\save\\patch3.fat',
      'WD2E_FR_2.5.0.0_install\\main_french.loc',
    ]);
    expect(destinations(instructions)).toEqual(['data_win64/patch3.dat', 'data_win64/patch3.fat']);
  });

  // mods/377 Indonesian: an installer exe at the top, the files under `manual copy/`
  it('ignores the installer exe beside the game folder', async () => {
    const { instructions } = await install([
      'Penting.txt', 'Watch Dogs 2.exe', 'baca.txt', 'manual copy\\Guide manual instal.txt',
      'manual copy\\data_win64\\patch3.dat', 'manual copy\\data_win64\\patch3.fat',
    ]);
    expect(destinations(instructions)).toEqual(['data_win64/patch3.dat', 'data_win64/patch3.fat']);
  });

  // mods/385 WD2 Redirector
  it('installs the redirector into bin', async () => {
    const { instructions } = await install(['bin\\wd2_redirector.asi', 'bin\\xinput9_1_0.dll']);
    expect(destinations(instructions)).toEqual(['bin/wd2_redirector.asi', 'bin/xinput9_1_0.dll']);
  });
});

describe('loose files for WD2 Redirector', () => {
  // mods/161 Better Rain, loose file
  it('strips the patch folder', async () => {
    const { instructions } = await install([
      'Better Better Rain (Update 2.0) (Loose Files)\\patch\\generated\\databases\\generic\\weatherpreset.lib',
      'Better Better Rain (Update 2.0) (Loose Files)\\patch\\generated\\databases\\generic\\weathersequence.lib',
    ]);
    expect(destinations(instructions)).toEqual([
      'data_win64/RedirectorData/generated/databases/generic/weatherpreset.lib',
      'data_win64/RedirectorData/generated/databases/generic/weathersequence.lib',
    ]);
  });

  // mods/255 Godray Loose Files
  it('cuts at the archive top folders', async () => {
    const { instructions } = await install([
      'Godray Loose Files (1.1)\\engine\\settings\\defaultrenderconfig.xml',
      'Godray Loose Files (1.1)\\generated\\databases\\generic\\weatherpreset.lib',
    ]);
    expect(destinations(instructions)).toEqual([
      'data_win64/RedirectorData/engine/settings/defaultrenderconfig.xml',
      'data_win64/RedirectorData/generated/databases/generic/weatherpreset.lib',
    ]);
  });

  // mods/405 Optional ModMerger Loose Files (trimmed)
  it('reads loose_patch_files as the inside of patch3', async () => {
    const { instructions } = await install([
      'README_MODMERGER.txt',
      'loose_patch_files\\languages\\main_english.loc',
      'loose_patch_files\\ui\\fire\\sources\\textures\\ingame\\apps\\ubisoftclub\\progressbar.xbt',
    ]);
    expect(destinations(instructions)).toEqual([
      'data_win64/RedirectorData/languages/main_english.loc',
      'data_win64/RedirectorData/ui/fire/sources/textures/ingame/apps/ubisoftclub/progressbar.xbt',
    ]);
  });

  // mods/300 Lethal Headshots: "Drag the .lib into patch > generated > databases > generic"
  it('places a bare .lib in generated/databases/generic', async () => {
    const { instructions } = await install(['Lethal Headshots\\Installation.txt', 'Lethal Headshots\\locationdamageconfig.lib']);
    expect(destinations(instructions)).toEqual(['data_win64/RedirectorData/generated/databases/generic/locationdamageconfig.lib']);
  });

  // mods/309 No Deathscreen Slo-mo, mods/391 Aim assist off
  it('places a bare .obj in generated/databases/generic', async () => {
    const { instructions } = await install(['cameraconfig_3ecffbe9.obj']);
    expect(destinations(instructions)).toEqual(['data_win64/RedirectorData/generated/databases/generic/cameraconfig_3ecffbe9.obj']);
  });

  // mods/301 No Unrealistic Tracers: "copy these two .xbt files into patch > graphics > gfx > _common"
  it('places gfx_*.xbt in graphics/gfx/_common and drops desktop.ini', async () => {
    const { instructions } = await install([
      'No Unrealistic Bullet Tracers\\ReadMeOrDie.txt', 'No Unrealistic Bullet Tracers\\desktop.ini',
      'No Unrealistic Bullet Tracers\\gfx_d_bullet_tracer_d.xbt', 'No Unrealistic Bullet Tracers\\gfx_d_flammeches.xbt',
    ]);
    expect(destinations(instructions)).toEqual([
      'data_win64/RedirectorData/graphics/gfx/_common/gfx_d_bullet_tracer_d.xbt',
      'data_win64/RedirectorData/graphics/gfx/_common/gfx_d_flammeches.xbt',
    ]);
  });

  // mods/258 WD2E Spanish
  it('places WD2E translations in languages', async () => {
    const { instructions } = await install(['main_mexican.loc', 'main_spanish.loc']);
    expect(destinations(instructions)).toEqual([
      'data_win64/RedirectorData/languages/main_mexican.loc',
      'data_win64/RedirectorData/languages/main_spanish.loc',
    ]);
  });

  // synthetic: a lone xml with no archive folder
  it('refuses bare game files it can not place', async () => {
    const { instructions } = await install(['MainMenu.StartScreen.xml']);
    expect(errorOf(instructions)?.source).toMatch(/can't tell where/);
  });
});

describe('bin', () => {
  // mods/387 Sky Flicker Fix
  it('puts ASI plugins and their loader into bin', async () => {
    const { instructions } = await install([
      'WD2SkyFix-LICENSE.txt', 'WD2SkyFix-README.txt', 'WD2SkyFix.asi', 'WD2SkyFix.ini', 'dinput8.dll',
    ]);
    expect(destinations(instructions)).toEqual(['bin/WD2SkyFix.asi', 'bin/WD2SkyFix.ini', 'bin/dinput8.dll']);
  });

  // mods/140 More Realistic More Immersive (51 files, trimmed)
  it('puts a ReShade preset with its shaders into bin', async () => {
    const { instructions } = await install([
      'More Realistic More Immersive.ini', 'ReShade.ini', 'dxgi.dll',
      'reshade-shaders\\Shaders\\SweetFX\\CAS.fx', 'reshade-shaders\\Textures\\LUT.png',
    ]);
    expect(destinations(instructions)).toEqual([
      'bin/More Realistic More Immersive.ini', 'bin/ReShade.ini', 'bin/dxgi.dll',
      'bin/reshade-shaders/Shaders/SweetFX/CAS.fx', 'bin/reshade-shaders/Textures/LUT.png',
    ]);
  });

  // mods/319 Real Life ReShade: an optional NVIDIA tool two folders down is not installed
  it('keeps the preset and drops the optional NVIDIA tool', async () => {
    const opt = 'OPTIONAL (If your screen is flickering in the game)';
    const { instructions } = await install([
      `${opt}\\IMPORTANT (INSTRUCTIONS).txt`, `${opt}\\Watch Dogs 2.nip`,
      `${opt}\\nvidiaProfileInspector\\Reference.xml`, `${opt}\\nvidiaProfileInspector\\nvidiaProfileInspector.exe`,
      `${opt}\\nvidiaProfileInspector\\nvidiaProfileInspector.exe.config`,
      'ReShade Pro Watch Dogs 2 (1080p).ini',
    ]);
    expect(destinations(instructions)).toEqual(['bin/ReShade Pro Watch Dogs 2 (1080p).ini']);
  });

  // mods/396 Luma DLSS (54 files, trimmed)
  it('keeps the Luma folder next to the addon', async () => {
    const { instructions } = await install(['Luma-Watch Dogs 2.addon', 'Luma\\Global\\Luma_Copy_PS.hlsl', 'dxgi.dll']);
    expect(destinations(instructions)).toEqual(['bin/Luma-Watch Dogs 2.addon', 'bin/Luma/Global/Luma_Copy_PS.hlsl', 'bin/dxgi.dll']);
  });
});

describe('ScriptHook', () => {
  // mods/303 Blood for Blood
  it('puts a ScriptHook folder into bin', async () => {
    const { instructions } = await install([
      'Intro_EN.txt', 'ScriptHook\\data\\scripts\\trainer\\menu\\BloodForBlood.lua', 'ScriptHook\\data\\scripts\\trainer\\menu\\menu.lua',
    ]);
    expect(destinations(instructions)).toEqual([
      'bin/ScriptHook/data/scripts/trainer/menu/BloodForBlood.lua', 'bin/ScriptHook/data/scripts/trainer/menu/menu.lua',
    ]);
  });

  // mods/261 Scripthook Trainer Extended (38 files, trimmed)
  it('puts the contents of the data folder into ScriptHook/data', async () => {
    const { instructions } = await install([
      'config.json', 'lua\\game\\WD2E.lua', 'lua\\main.lua', 'scripts\\trainer\\commands.lua',
    ]);
    expect(destinations(instructions)).toEqual([
      'bin/ScriptHook/data/config.json', 'bin/ScriptHook/data/lua/game/WD2E.lua',
      'bin/ScriptHook/data/lua/main.lua', 'bin/ScriptHook/data/scripts/trainer/commands.lua',
    ]);
  });

  it('recognizes ScriptHook packages with any Lua filename and manifest.json', async () => {
    const { instructions } = await install(['CustomScript/runner.lua', 'CustomScript/manifest.json']);
    expect(destinations(instructions)).toEqual([
      'bin/ScriptHook/data/scripts/CustomScript/runner.lua',
      'bin/ScriptHook/data/scripts/CustomScript/manifest.json',
    ]);
  });

  // mods/359 LuaU (trimmed): a package folder with main.lua + manifest.json
  it('puts a script package into data/scripts', async () => {
    const { instructions } = await install(['LuaU\\Math.lua', 'LuaU\\README.txt', 'LuaU\\main.lua', 'LuaU\\manifest.json']);
    expect(destinations(instructions)).toEqual([
      'bin/ScriptHook/data/scripts/LuaU/Math.lua', 'bin/ScriptHook/data/scripts/LuaU/main.lua',
      'bin/ScriptHook/data/scripts/LuaU/manifest.json',
    ]);
  });

  // synthetic, from mods/189's page: "Place TheSnitcher.lua into bin\ScriptHook\data\scripts\trainer\menu"
  it('puts a bare menu plugin into the trainer menu folder', async () => {
    const { instructions } = await install(['The Snitcher\\TheSnitcher.lua', 'The Snitcher\\readme.txt']);
    expect(destinations(instructions)).toEqual(['bin/ScriptHook/data/scripts/trainer/menu/TheSnitcher.lua']);
  });

  // synthetic, from mods/232's page: "Drag GraphicKits.lua to your Scripthook/data/lua/game folder"
  it('puts GraphicKits.lua into data/lua/game', async () => {
    const { instructions } = await install(['GraphicKits.lua']);
    expect(destinations(instructions)).toEqual(['bin/ScriptHook/data/lua/game/GraphicKits.lua']);
  });

  // synthetic, from mods/171's page: "copy the data folder into your ScriptHook directory"
  it('puts a ScriptHook data folder into ScriptHook', async () => {
    const { instructions } = await install(['Animation Menu\\data\\scripts\\trainer\\menu\\AnimMenu.lua']);
    expect(destinations(instructions)).toEqual(['bin/ScriptHook/data/scripts/trainer/menu/AnimMenu.lua']);
  });
});

describe('tools and refusals', () => {
  it('installs Disrupt Manager under its game-root folder', async () => {
    const { instructions } = await install([
      'Disrupt_Manager/DisruptManager.exe',
      'Disrupt_Manager/DisruptManager.dll',
    ], 'Disrupt Manager');
    expect(destinations(instructions)).toEqual([
      'Disrupt_Manager/DisruptManager.exe',
      'Disrupt_Manager/DisruptManager.dll',
    ]);
  });

  it('creates packages from loose metadata and keeps verified nested packages', async () => {
    const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'wd2-package-'));
    const added: string[][] = [];
    const zip = {
      async list(file: string, _opts: object, visit: Function) {
        visit([{ name: file.endsWith('other.zip') ? 'docs/info.xml' : 'INFO.XML' }]);
      },
      async add(_file: string, paths: string[]) { added.push(paths.map(file => path.relative(temp, file))); },
    };
    try {
      const result = await installWatchDogs2([
        'A/Mod/info.xml', 'A/Mod/content/data.lib', 'B/mod/info.xml', 'prebuilt/Mod.zip', 'other.zip',
      ], temp, 'watchdogs2', { zip });
      expect(destinations(result.instructions)).toEqual([
        'Disrupt_Manager/Watch Dogs 2/Mod.zip', 'Disrupt_Manager/Watch Dogs 2/Mod_2.zip',
        'Disrupt_Manager/Watch Dogs 2/mod_3.zip',
      ]);
      expect(added).toEqual([[path.join('A/Mod/info.xml'), path.join('A/Mod/content')], [path.join('B/mod/info.xml')]]);
    } finally { fs.rmSync(temp, { recursive: true, force: true }); }
  });

  it('keeps wrapped tools together and excludes unrelated files', async () => {
    const result = await install(['readme.md', 'app/DisruptManager.exe', 'app/lib/a.dll']);
    expect(destinations(result.instructions)).toEqual(['Disrupt_Manager/DisruptManager.exe', 'Disrupt_Manager/lib/a.dll']);
  });

  it('handles wrapped binary mods and nested ScriptHook assets', async () => {
    expect(destinations((await install(['Mod/EngineInjector.exe', 'Mod/x.addon64'])).instructions))
      .toEqual(['bin/EngineInjector.exe', 'bin/x.addon64']);
    expect(destinations((await install(['manifest.json', 'src/main.lua', 'icons/map.png'], 'Map')).instructions))
      .toEqual(['manifest.json', 'src/main.lua', 'icons/map.png'].map(file => 'bin/ScriptHook/data/scripts/Map/' + file));
  });

  it('keeps companion data with binaries and world archives in their own subfolder', async () => {
    expect(destinations((await install(['Wrapper/Mod.asi', 'Wrapper/assets/config.json', 'Wrapper/assets/icons/logo.png'])).instructions))
      .toEqual(['bin/Mod.asi', 'bin/assets/config.json', 'bin/assets/icons/logo.png']);
    expect(destinations((await install(['worlds/city/map.fat', 'worlds/city/map.dat'])).instructions))
      .toEqual(['data_win64/worlds/city/map.fat', 'data_win64/worlds/city/map.dat']);
    expect(errorOf((await install(['WorldSave.sav', 'SandboxSettings.ini'])).instructions)?.value).toBe('fatal');
  });

  it('uses the chosen packed pair, loose overrides and game root', async () => {
    const choose = async (folders: string[]) => folders[1]!;
    const pick = async (files: string[]) => copies((await installWatchDogs2(files, 'mod', 'watchdogs2', { choose })).instructions);
    expect(await pick(['A/custom.fat', 'A/custom.dat', 'B/custom.fat', 'B/custom.dat', 'original/custom.fat']))
      .toEqual([['B/custom.fat', 'data_win64/custom.fat'], ['B/custom.dat', 'data_win64/custom.dat']]);
    expect(await pick(['A/bin/x.dll', 'B/bin/x.dll'])).toEqual([['B/bin/x.dll', 'bin/x.dll']]);
    expect(await pick(['A/worlds/map.xml', 'B/worlds/map.xml', 'sequences/start.xml', 'RedirectorData/flags.bin']))
      .toEqual([['B/worlds/map.xml', 'data_win64/RedirectorData/worlds/map.xml'],
        ['sequences/start.xml', 'data_win64/RedirectorData/sequences/start.xml'],
        ['RedirectorData/flags.bin', 'data_win64/RedirectorData/flags.bin']]);
  });

  it('requires consent for fallback and rejects unsafe paths before routing', async () => {
    const options = { confirmRoot: async () => true };
    const run = (file: string) => installWatchDogs2([file], 'mod', 'watchdogs2', options);
    expect(destinations((await run('unknown/path.xyz')).instructions)).toEqual(['unknown/path.xyz']);
    for (const bad of ['../foo.dll', 'bin/../x.dll', 'C:\\abc.dll', '/info.xml', 'settings.nip', 'WD2_GamerProfile.xml']) {
      expect(errorOf((await run(bad)).instructions)?.value).toBe('fatal');
    }
  });

  it('installs an Engine Injector executable into bin', async () => {
    const { instructions } = await install(['EngineInjector.exe']);
    expect(destinations(instructions)).toEqual(['bin/EngineInjector.exe']);
  });

  // mods/372 Pioneer (1437 files, trimmed)
  it('installs a program into tools/<mod name>', async () => {
    const { instructions } = await install(['Pioneer_Manager.exe', 'PyQt6\\Qt6\\plugins\\platforms\\qwindows.dll', 'python313.dll'], 'Pioneer');
    expect(destinations(instructions)).toEqual([
      'tools/Pioneer/Pioneer_Manager.exe', 'tools/Pioneer/PyQt6/Qt6/plugins/platforms/qwindows.dll', 'tools/Pioneer/python313.dll',
    ]);
  });

  // mod 45: the downloaded archive contains 2688/1.save and 2688/4.save.
  it('stages Ubisoft saves under tools for manual import', async () => {
    const { instructions } = await install(['2688/1.save', '2688/4.save'], 'Unlock all abilities');
    expect(copies(instructions)).toEqual([
      ['2688/1.save', 'tools/Watch Dogs 2 Save Imports/Unlock all abilities/2688/1.save'],
      ['2688/4.save', 'tools/Watch Dogs 2 Save Imports/Unlock all abilities/2688/4.save'],
    ]);
  });

  it('refuses save archives without a recognized game-id folder', async () => {
    const { instructions } = await install(['1.save', '4.save']);
    expect(errorOf(instructions)?.source).toMatch(/3619 or 2688 folder/);
    expect(copies(instructions)).toEqual([]);
  });

  // mods/231 Graphics Optimization
  it('refuses WD2_GamerProfile.xml', async () => {
    const { instructions } = await install(['WD2_GamerProfile.XML']);
    expect(errorOf(instructions)?.source).toMatch(/My Games/);
  });

  // mods/338 RTX flicker fix
  it('refuses an NVIDIA profile', async () => {
    const { instructions } = await install(['WD2_30_40_fix.nip']);
    expect(errorOf(instructions)?.source).toMatch(/NVIDIA Profile Inspector/);
  });

  it('refuses an archive of readmes', async () => {
    const { instructions } = await install(['readme.txt', 'screenshot.png']);
    expect(errorOf(instructions)?.source).toMatch(/nothing/);
  });
});

describe('checkDeployment', () => {
  const game = () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wd2-'));
    fs.mkdirSync(path.join(dir, 'bin', 'ScriptHook', 'data', 'scripts', 'trainer', 'menu'), { recursive: true });
    return dir;
  };
  const run = async (gamePath: string, relPaths: string[]) => {
    const sent: Record<string, unknown>[] = [];
    const dismissed: string[] = [];
    const api = {
      getState: () => ({
        persistent: { profiles: { p1: { gameId: 'watchdogs2' } } },
        settings: { gameMode: { discovered: { watchdogs2: { path: gamePath } } } },
      }),
      sendNotification: (n: Record<string, unknown>) => sent.push(n),
      dismissNotification: (id: string) => dismissed.push(id),
    };
    await checkDeployment({ profileId: 'p1', deployment: { '': relPaths.map(relPath => ({ relPath, source: 'm' })) }, api });
    return { sent: sent.map(n => n.id), dismissed };
  };

  it('warns when RedirectorData is used without the redirector', async () => {
    const dir = game();
    expect((await run(dir, ['data_win64\\RedirectorData\\generated\\databases\\generic\\x.lib'])).sent)
      .toEqual(['watchdogs2-redirector-missing']);
    fs.writeFileSync(path.join(dir, 'bin', 'wd2_redirector.asi'), '');
    expect((await run(dir, ['data_win64\\RedirectorData\\generated\\databases\\generic\\x.lib'])).sent).toEqual([]);
  });

  it('warns about a menu plugin no menu file includes', async () => {
    const dir = game();
    const menu = path.join(dir, 'bin', 'ScriptHook', 'data', 'scripts', 'trainer', 'menu');
    fs.writeFileSync(path.join(menu, 'menu.lua'), 'include("Other.lua")\n');
    fs.writeFileSync(path.join(menu, 'TheSnitcher.lua'), '-- plugin');
    const rel = 'bin\\ScriptHook\\data\\scripts\\trainer\\menu\\TheSnitcher.lua';
    expect((await run(dir, [rel])).sent).toEqual(['watchdogs2-menu-includes']);
    fs.writeFileSync(path.join(menu, 'menu.lua'), 'include("Other.lua")\ninclude("TheSnitcher.lua")\n');
    expect((await run(dir, [rel])).sent).toEqual([]);
    expect(unreferencedMenuScripts(menu, ['thesnitcher.lua'])).toEqual([]);
  });

  it('ignores other games', async () => {
    const api = { getState: () => ({ persistent: { profiles: { p1: { gameId: 'skyrim' } } } }), sendNotification: () => { throw new Error('no'); } };
    await expect(checkDeployment({ profileId: 'p1', deployment: {}, api })).resolves.toBeUndefined();
  });
});
