'use strict';
const fs = require('fs');
const path = require('path');
const os = require('os');
const { createHash } = require('crypto');
const exec = require('util').promisify(require('child_process').execFile);

// Nexus xcom/88 file 1000004746, PC EW 1.0. Other versions have different
// setup logic. Only this exact file is eligible for the managed import.
const SETUP = '1565b6449b2e5c2180b0c8c7b7957102c2d9ae1217c1eca69dc45ffc28cee8fe';
const INNO = '946bd06d8b3722a791fea4d84f496139eef6faef61640924cb72f5f1998a68e1';
const RELEASE = 'https://github.com/dscharrer/innoextract/releases/download/1.9/innoextract-1.9-windows.zip';
const ZIP = '6989342c9b026a00a72a38f23b62a8e6a22cc5de69805cf47d68ac2fec993065';
const EW = 'XEW/Binaries/Win32/XComEW.exe';
function check(file, hash) {
  return createHash('sha256').update(fs.readFileSync(file)).digest('hex') === hash;
}
function isSetup(file) {
  return fs.statSync(file).size === 97963309 && check(file,SETUP);
}
function patchExecutable(original, xml) {
  const output = Buffer.from(original);
  const read = hex => Buffer.from(hex.replace(/\s+/g,''),'hex');
  const changes = [...xml.matchAll(/<FindValue>([\da-f\s]+)<\/FindValue>[\s\S]*?<ReplaceValue>([\da-f\s]+)<\/ReplaceValue>/gi)];
  if (changes.length !== 3) throw Error('Unexpected Long War 1.0 setup data.');
  for (const [,find,replace] of changes) {
    const from = read(find), to = read(replace);
    const at = output.indexOf(from);
    if (!from.length || from.length !== to.length || at < 0 || output.lastIndexOf(from) !== at)
      throw Error('Long War 1.0 requires a compatible, clean Enemy Within executable. Purge any previous installation first.');
    to.copy(output,at);
  }
  return output;
}
async function extract(file, root, dir, extractor) {
  if (!isSetup(file) || !check(extractor,INNO)) throw Error('Unexpected installer or innoextract version.');
  const work = fs.mkdtempSync(path.join(dir,'lw-'));
  const app = path.join(work,'app');
  const original = path.join(root,EW);
  if (!fs.existsSync(original) || fs.existsSync(original+'.vortex_backup'))
    throw Error('Install Enemy Within and purge any previous executable replacements first.');
  // Run a pinned extractor from an isolated directory. Never run setup scripts.
  const scratch = fs.mkdtempSync(path.join(os.tmpdir(),'xcom-inno-'));
  try {
    const exe = path.join(scratch,'innoextract.exe');
    fs.copyFileSync(extractor,exe);
    if (!check(exe,INNO)) throw Error('Unexpected extractor.');
    await exec(exe,['-s','-m','-d',work,path.resolve(file)],{cwd:scratch,windowsHide:true,timeout:180000});
  } finally { fs.rmSync(scratch,{recursive:true,force:true}); }
  const xml = fs.readFileSync(path.join(app,'Long War Files','Long_War_EW_Config_exe.xml'),'utf8');
  const game = path.join(app,'XComGame');
  const instructions = [];
  function walk(folder) {
    for (const item of fs.readdirSync(folder,{withFileTypes:true})) {
      const src = path.join(folder,item.name);
      if (item.isDirectory()) walk(src);
      else if (item.isFile()) instructions.push({type:'copy',source:path.relative(dir,src),destination:path.join('XEW',path.relative(app,src))});
      else throw Error('Unexpected link in Long War payload.');
    }
  }
  walk(game);
  if (instructions.length !== 380) throw Error('Incomplete Long War payload.');
  const patched = path.join(work,'XComEW.exe');
  fs.writeFileSync(patched,patchExecutable(fs.readFileSync(original),xml));
  instructions.push({type:'copy',source:path.relative(dir,patched),destination:EW});
  return { instructions };
}

function download(url, redirects=4) {
  return new Promise((resolve,reject) => {
    require('https').get(url,{timeout:30000},res=>{
      if (res.statusCode >= 300 && res.statusCode < 400 && redirects && res.headers.location?.startsWith('https://')) {
        res.resume();
        return resolve(download(res.headers.location,redirects-1));
      }
      if (res.statusCode !== 200) { res.resume(); return reject(Error('innoextract download failed: '+res.statusCode)); }
      const chunks=[];
      let size=0;
      res.on('data',chunk=>{
        if ((size+=chunk.length)>8*1024*1024) res.destroy(Error('Unexpected extractor archive size'));
        else chunks.push(chunk);
      });
      res.on('end',()=>resolve(Buffer.concat(chunks)));
      res.on('error',reject);
    }).on('timeout',function(){this.destroy(Error('Download timed out'));}).on('error',reject);
  });
}

async function resolveExtractor(api,util) {
  const t = key => api.translate(key, { ns: api.NAMESPACE });
  const tool = path.join(util.getVortexPath('userData'),'xcom-tools','innoextract.exe');
  if (fs.existsSync(tool) && check(tool,INNO)) return tool;
  const response = await api.showDialog('question',t('Long War archive support'),{
    text:t('Choose innoextract 1.9 for Windows or download the verified release from GitHub. The setup program will not run.') + '\n'+RELEASE,
  },[{label:t('Cancel')},{label:t('Select file')},{label:t('Download')}]);
  if (response.action===t('Select file')) {
    const picked=await api.selectFile({title:t('Choose innoextract.exe 1.9'),properties:['openFile']});
    if (picked) return picked;
  }
  if (response.action!==t('Download')) throw new util.UserCanceled();
  const temp=fs.mkdtempSync(path.join(os.tmpdir(),'xcom-tool-'));
  try {
    const file=path.join(temp,'inno.zip');
    fs.writeFileSync(file,await download(RELEASE));
    if (!check(file,ZIP)) throw Error('innoextract download failed verification.');
    await new util.SevenZip().extractFull(file,path.join(temp,'out'));
    const unpacked=path.join(temp,'out','innoextract.exe');
    if (!check(unpacked,INNO)) throw Error('innoextract failed verification.');
    fs.mkdirSync(path.dirname(tool),{recursive:true});
    fs.copyFileSync(unpacked,tool,fs.constants.COPYFILE_EXCL);
    return tool;
  } finally { fs.rmSync(temp,{recursive:true,force:true}); }
}

// Vortex's archive reader cannot open Inno Setup. Wrap the unchanged original
// for start-install. Reinstalls always derive a fresh copy from a clean base.
async function start(api,util,setup) {
  const temp=fs.mkdtempSync(path.join(os.tmpdir(),'xcom-lw-'));
  try {
    const zip=path.join(temp,'Long War EW 1.0 for PC-88-1-0.zip');
    const source = path.join(temp,'Long War EW 1.0 for PC-88-1-0.exe');
    fs.copyFileSync(setup,source);
    await new util.SevenZip().add(zip,[source],{raw:['-tzip','-mx=0']});
    await new Promise((resolve,reject)=>{
      api.events.emit('start-install',zip,(error,id)=>error ? reject(error) : resolve(id));
    });
  } finally { fs.rmSync(temp,{recursive:true,force:true}); }
}
module.exports={isSetup,extract,patchExecutable,resolveExtractor,start};
