'use strict';
const fs = require('node:fs');
const path = require('node:path');
const shared = fs.readdirSync(__dirname).filter(name => /^save-.*\.js$/.test(name));

function stageExtension(source, stage) {
  fs.accessSync(path.join(source, 'info.json'));
  fs.accessSync(path.join(source, 'save-game-config.js'));
  for (const name of shared) {
    if (fs.existsSync(path.join(source, name))) {
      throw new Error('Remove the duplicate ' + name + ' from the game source. The base page supplies it.');
    }
  }
  fs.cpSync(source, stage, { recursive: true });
  const localeDir = path.join(source, 'locales');
  if (fs.existsSync(localeDir)) {
    const loader = path.resolve(__dirname, '../tools/localization.js');
    require(loader).readCatalogs(localeDir, message => { throw Error(message); });
    fs.copyFileSync(loader, path.join(stage, 'localization.js'));
  }
  for (const name of shared) fs.copyFileSync(path.join(__dirname, name), path.join(stage, name));
}

function checkBaseFiles(folder) {
  for (const name of shared) {
    if (!fs.readFileSync(path.join(folder, name)).equals(fs.readFileSync(path.join(__dirname, name)))) {
      throw new Error('Packaged file differs from the base Save Games page: ' + name);
    }
  }
}
module.exports = { stageExtension, checkBaseFiles };
