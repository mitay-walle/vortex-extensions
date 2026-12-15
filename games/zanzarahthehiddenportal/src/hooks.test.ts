import { expect, it } from 'vitest';
import { installZanzarah } from './hooks';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';

it('routes ReShade shader packs alongside game textures without flattening includes', () =>
  plan(['reshade-shaders-slim/Shaders/FX/Color.fx','Pack/Textures/lut.png',
    'Pack/reshade-shaders/Shaders/FX/Color.fxh','Resources/Textures/foo.dds',
    'Loose.fx','Pack/reshade-shaders/setup.dll','x64/dxgi.dll'],
  ['System/reshade-shaders/Shaders/FX/Color.fx','System/reshade-shaders/Textures/lut.png',
    'System/reshade-shaders/Shaders/FX/Color.fxh','Resources/Textures/foo.dds',
    'System/reshade-shaders/Shaders/Loose.fx']));

it('identifies arbitrary preset names by content and leaves unrelated INIs alone', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'zz-presets-'));
  try {
    await writeFile(join(dir,'Fairy Garden.ini'), '\uFEFFTechniques=Deband@Deband.fx\n');
    await writeFile(join(dir,'other.ini'), '[Display]\nWidth=640');
    await writeFile(join(dir,'ReShade.ini'), '[GENERAL]\nPresetPath=other.ini');
    const result = await installZanzarah(['Fairy Garden.ini','other.ini','ReShade.ini'],dir);
    expect(result.instructions).toEqual([
      { type:'copy',source:'Fairy Garden.ini',destination:'System/Fairy Garden.ini' },
      { type:'setmodtype',value:'root' }]);
  } finally { await rm(dir,{recursive:true,force:true}); }
});

async function plan(archive: string[], destinations: string[]) {
  const { instructions } = await installZanzarah(archive);
  expect(instructions).toEqual([
    ...destinations.map(destination => ({ type: 'copy', source: expect.any(String), destination })),
    { type: 'setmodtype', value: 'root' },
  ]);
}

it('isolates installed save packs from live slots', () =>
  plan(['Save/_0000.dat','Save/test.dat'],['Vortex Save Packs/Save/_0000.dat']));
it('routes loose Bink wrappers and movies together', () =>
  plan(['HD/binkw32.dll','HD/_i000.bik'],['System/binkw32.dll','Resources/Videos/_i000.bik']));
it('keeps the video-only wrapper independent of the window fix', () =>
  plan(['System/binkw32.dll'], ['System/binkw32.dll']));
it('Windows Play archive', () => {
  const files = ['System/DDraw.dll', 'System/D3DImm.dll', 'System/dgVoodoo.conf'];
  return plan(files, files);
});
it('selects the x86 sources from dgVoodoo 2.87.6', async () => {
  const { instructions } = await installZanzarah([
    'MS/arm64_chpe_x86/DDraw.dll', 'MS/arm64_chpe_x86/D3DImm.dll', 'MS/x64/D3D9.dll',
    'MS/x86/DDraw.dll', 'MS/x86/D3DImm.dll', 'MS/x86/D3D9.dll', 'dgVoodoo.conf',
  ]);
  expect(instructions).toEqual([
    { type: 'copy', source: 'MS/x86/DDraw.dll', destination: 'System/DDraw.dll' },
    { type: 'copy', source: 'MS/x86/D3DImm.dll', destination: 'System/D3DImm.dll' },
    { type: 'copy', source: 'dgVoodoo.conf', destination: 'System/dgVoodoo.conf' },
    { type: 'setmodtype', value: 'root' },
  ]);
});
it('Nexus 1 main folder without optional and restore variants (reconstructed)', async () => {
  const source = 'Global/Mod files/Data/_fb0x01.fbs';
  const { instructions } = await installZanzarah([source, 'Original files/Data/_fb0x01.fbs', 'Hard/Data/_fb0x01.fbs']);
  expect(instructions).toEqual([{type:'copy',source,destination:'Data/_fb0x01.fbs'}, {type:'setmodtype',value:'root'}]);
});
it('localization overlay, save protection (reconstructed)', () =>
  plan(['UA\\Data\\header.dat', 'UA/Resources/Videos/_i000.bik', 'System/Saves/opt_callsign.ini'],
    ['Data/header.dat','Resources/Videos/_i000.bik']));
it('Nexus 4 remains interactive', () =>
  plan(['ZanzarahResolutionPatcher.exe'], ['Tools/ZanzarahResolutionPatcher.exe']));
it('rejects alternatives and unsafe paths', async () => {
  for (const files of [['a/DDraw.dll','b/ddraw.dll'],['System/../file'],['Save/test.sav']]) {
    expect((await installZanzarah(files)).instructions).toEqual([{ type:'error', value:'fatal', source:expect.any(String) }]);
  }
});
it('Nexus 3 file 7 keeps database, bitmap and texture paths', () => {
  const paths = ['Data/_fb0x02.fbs', 'Data/_fb0x06.fbs', 'Resources/BITMAPS/FNT000M.BMP',
    'Resources/TEXTURES/MISC/BMS000M.dds', 'Resources/TEXTURES/MISC/BMS000T.DDS'];
  return plan(['Data/', ...paths], paths);
});

it('deploys the bundled Studio launcher only at its package path', () =>
  plan(['System/Studio/Studio.cmd','System/other.cmd','Studio.cmd','System/Studio/setup.bat'],
       ['System/Studio/Studio.cmd']));
it('protects slot companions alongside installed saves',()=>plan(['Save/_0000.dat','Save/_0000.zpos','Save/_0000.zmod','Save/ZanGlobals.zmod'],['Vortex Save Packs/Save/_0000.dat','Vortex Save Packs/Save/_0000.zpos','Vortex Save Packs/Save/_0000.zmod']));
