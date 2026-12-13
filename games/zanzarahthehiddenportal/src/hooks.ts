const fail = (source: string) => ({ instructions: [{ type: 'error', value: 'fatal', source }] });

export async function installZanzarah(files: string[]) {
  const entries = files.filter(f => !/[\\/]$/.test(f))
    .map(source => ({ source, parts: source.split(/[\\/]/) }));
  const main = (s: string) => /^mod files$/i.test(s);
  const globalMod = entries.some(({ parts }) => parts.some(main));
  const targets = new Set<string>();
  const instructions = [];
  for (const { source, parts } of entries) {
    if (parts.some(p => !p || /:|[. ]$/.test(p))) return fail('Unsafe path: ' + source);
    if (globalMod && !parts.some(main)) continue;
    if (parts.some(p => /^(saves?|logs|original files|оригинальные файлы|x64|arm64(?:x|_chpe_x86)?)$/i.test(p))) continue;
    const name = parts.pop()!;
    if (/\.(sav|bak|cmd|bat|ps1|reg|lnk)$/i.test(name)) continue;
    const root = parts.findIndex(p => /^(data|resources|system|configs)$/i.test(p));
    const resource = parts.findIndex(p => /^(audio|videos|bitmaps|models|effects|worlds)$/i.test(p));
    let destination: string;
    if (root >= 0) destination = [...parts.slice(root), name].join('/');
    else if (resource >= 0) destination = ['Resources', ...parts.slice(resource), name].join('/');
    else if (/^(ddraw\.dll|d3dimm\.dll|dgvoodoo\.conf|zanthp.*\.exe|zanzarah\.exe|.*\.cfg)$/i.test(name)) destination = 'System/' + name;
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
