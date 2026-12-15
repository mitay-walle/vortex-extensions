'use strict';
// Accept only assets from one language in the Steam Fixer source archive.
// Leave the renderer, HD video wrapper, startup code and DATA_0.PAK alone.
const languages = {en:'English',ru:'Russian',uk:'Ukrainian',cz:'Czech',pl:'Polish',fr:'French'};
const normalize = file => file.replace(/\\/g,'/').toLowerCase();

async function select(files,api,t) {
  const marker = files.map(normalize).find(f=>/^(?:[^/]+\/)?install_zms\.ps1$/.test(f));
  if (!marker) return;
  const prefix = marker.slice(0,-'install_zms.ps1'.length)+'localization/';
  const entries = files.map(source=>({source,name:normalize(source)}))
    .filter(({name})=>name.startsWith(prefix))
    .map(({source,name})=>({source,name:name.slice(prefix.length)}));
  const options = Object.keys(languages).filter(code=>['02','06'].every(n=>
    entries.some(({name})=>name===code+'/_fb0x'+n+'.fbs')));
  const fail = () => ({instructions:[{type:'error',value:'fatal',source:t('Incomplete or ambiguous Steam Fixer archive.')}]});
  if (!options.length || /[:]|[. ]\//.test(prefix)) return fail();
  const result = await api.showDialog('question',t('ZanZarah language'),{
    text:t('Choose one language. Missing media use the installed game files. Leave videos unchecked to keep HD replacements.'),
    checkboxes:[
      {id:'voices',text:t('Include Amy voice files'),value:true},
      {id:'videos',text:t('Include localized videos'),value:false},
    ],
  },[{label:t('Cancel')},...options.map(code=>({label:t(languages[code])}))]);
  const lang = options.find(code=>result.action===t(languages[code]));
  if (!lang) throw new (require('vortex-api').util.UserCanceled)();
  const instructions = [];
  const targets = new Set();
  for (const {source,name} of entries) {
    const [code,...parts] = name.split('/');
    const overlay = code==='overlay_ru' && (lang==='ru' || lang==='uk');
    if (code!==lang && !overlay) continue;
    const file = parts.join('/');
    if (!/^[a-z0-9_]+(?:\/[a-z0-9_]+)*\.[a-z0-9]+$/.test(file) ||
        /^(con|prn|aux|nul|com\d|lpt\d)\./.test(parts.at(-1))) continue;
    let destination;
    if (/^resources\/(bitmaps|textures\/(models|misc)|worlds)\/[^/]+\.(bmp|dds|raw|bsp)$/.test(file))
      destination = 'Resources/'+parts.slice(1).join('/');
    else if (overlay) continue;
    else if (/^_fb0x0[26]\.fbs$/.test(file)) destination = 'Data/'+file;
    else if (result.input?.voices && /^audio\/sfx\/voices\/amy\/[^/]+\.wav$/.test(file))
      destination = 'Resources/Audio/SFX/VOICES/AMY/'+parts.at(-1);
    else if (result.input?.videos && /^video\/[^/]+\.bik$/.test(file))
      destination = 'Resources/Videos/'+parts.at(-1);
    else continue;
    if (targets.has(destination)) return fail();
    targets.add(destination);
    instructions.push({type:'copy',source,destination});
  }
  return {instructions:[...instructions,{type:'setmodtype',value:'root'}]};
}

module.exports = {select};
