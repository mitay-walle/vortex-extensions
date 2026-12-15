import { promises as fs } from 'fs';
import { join } from 'path';

const fail = (source: string) => ({ instructions: [{ type: 'error', value: 'fatal', source }] });

// Vortex supplies the extracted archive directory. Avoid treating arbitrary
// game configuration files as presets, even in a mixed archive.
async function preset(dir: string | undefined, parts: string[], name: string) {
  if (!/\.ini$/i.test(name) || /^(reshade|desktop|autorun|flownet)\.ini$/i.test(name)) return false;
  if (!dir) return /reshade.*preset|preset.*reshade/i.test(name);
  try {
    const file = join(dir, ...parts, name);
    const stat = await fs.lstat(file);
    if (!stat.isFile() || stat.size > 4 * 1024 * 1024) return false;
    return /^(?:Techniques|TechniqueSorting)\s*=/im.test((await fs.readFile(file, 'utf8')).replace(/^\uFEFF/, ''));
  } catch { return false; }
}

export async function installZanzarah(files: string[], dir?: string) {
  const entries = files.filter(f => !/[\\/]$/.test(f))
    .map(source => ({ source, parts: source.split(/[\\/]/) }));
  const main = (s: string) => /^mod files$/i.test(s);
  const globalMod = entries.some(({ parts }) => parts.some(main));
  const shaders = entries.some(({source}) => /\.(fx|fxh)$/i.test(source) || /(^|[\\/])reshade-shaders[\\/]/i.test(source));
  const targets = new Set<string>();
  const instructions = [];
  for (const { source, parts } of entries) {
    if (parts.some(p => !p || /:|[. ]$/.test(p))) return fail('Unsafe path: ' + source);
    if (globalMod && !parts.some(main)) continue;
    if (/^_\d{4}\.(dat|zpos|zmod)$/i.test(parts[parts.length-1])) {
      const destination = ['Vortex Save Packs', ...parts].join('/');
      if (targets.has(destination.toLowerCase())) return fail('Duplicate save: ' + source);
      targets.add(destination.toLowerCase());
      instructions.push({ type:'copy', source, destination });
      continue;
    }
    if (parts.some(p => /^(saves?|logs|original files|оригинальные файлы|x64|arm64(?:x|_chpe_x86)?)$/i.test(p))) continue;
    const name = parts.pop()!;
    const studio = [...parts,name].join('/').toLowerCase() === 'system/studio/studio.cmd';
    if (!studio && /\.(sav|bak|cmd|bat|ps1|reg|lnk)$/i.test(name)) continue;
    const root = parts.findIndex(p => /^(data|resources|system|configs)$/i.test(p));
    const resource = parts.findIndex(p => /^(audio|videos|bitmaps|models|effects|worlds)$/i.test(p));
    let destination: string;
    const shaderRoot = parts.findIndex(p => /^reshade-shaders$/i.test(p));
    const branch = parts.findIndex(p => /^(shaders|textures)$/i.test(p));
    const effect = /\.(fx|fxh)$/i.test(name);
    const texture = /\.(png|bmp|dds|jpg|jpeg|tga|webp)$/i.test(name);
    if (shaderRoot >= 0) {
      if (!effect && !texture) continue;
      destination = ['System', 'reshade-shaders', ...parts.slice(shaderRoot + 1), name].join('/');
    } else if (shaders && branch >= 0 && resource < 0 && (root < 0 || /^system$/i.test(parts[root])) &&
               (effect || texture)) {
      destination = ['System', 'reshade-shaders', ...parts.slice(branch), name].join('/');
    } else if (root >= 0) destination = [...parts.slice(root), name].join('/');
    else if (resource >= 0) destination = ['Resources', ...parts.slice(resource), name].join('/');
    else if (effect) destination = 'System/reshade-shaders/Shaders/' + name;
    else if (await preset(dir, parts, name)) destination = 'System/' + name;
    else if (/^(binkw32\.dll|ddraw\.dll|d3dimm\.dll|dgvoodoo\.conf|zanthp.*\.exe|zanzarah\.exe|.*\.cfg)$/i.test(name)) destination = 'System/' + name;
    else if (/^ZanzarahResolutionPatcher\.exe$/i.test(name)) destination = 'Tools/' + name;
    else if (/\.(fbs|fbe)$|^header\.dat$/i.test(name)) destination = 'Data/' + name;
    else if (/\.pak$/i.test(name)) destination = 'Resources/' + name;
    else if (/\.bik$/i.test(name)) destination = 'Resources/Videos/' + name;
    else continue;
    const key = destination.toLowerCase();
    if (targets.has(key)) return fail('Choose one variant before installing: ' + destination);
    targets.add(key);
    instructions.push({ type: 'copy', source, destination });
  }
  if (!instructions.length) return fail('No supported ZanZarah files. Extract one game-folder variant first.');
  return { instructions: [...instructions, { type: 'setmodtype', value: 'root' }] };
}
