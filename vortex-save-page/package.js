'use strict';
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { execFileSync } = require('node:child_process');
const [folder, output] = process.argv.slice(2);
if (!folder || !output || !/\.zip$/i.test(output)) throw new Error('Provide an extension directory and output.zip');
const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'vortex-save-check-'));
const seven = process.env.SEVENZIP || 'C:/Program Files/7-Zip/7z.exe';
try {
  const zip = path.join(temp,'extension.zip');
  const unpacked = path.join(temp,'unpacked');
  const stage = path.join(temp,'stage');
  require('./stage').stageExtension(folder, stage);
  execFileSync(seven, ['a','-tzip',zip,'.'], {cwd: stage});
  execFileSync(seven, ['x',zip,'-o'+unpacked]);
  execFileSync(process.execPath, [path.join(__dirname,'verify.js'),unpacked], {stdio:'inherit'});
  fs.copyFileSync(zip,output);
} finally {
  fs.rmSync(temp,{recursive:true,force:true});
}
