import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import localization from './localization.js';
import games from './game-ids.cjs';

const root = path.resolve(import.meta.dirname, '..');
const gdl = path.resolve(process.env.GDL_DIR || path.join(root, 'gdl'));
const id = process.argv[2];
if (!games.includes(id)) throw Error('Choose a game: ' + games.join(', '));
process.chdir(path.join(root, 'games', id));
const catalogs = localization.readCatalogs('src/locales', message => { throw Error(message); });
if (!catalogs.has('ru') || !Object.keys(catalogs.get('en') || {}).length) throw Error('Missing en/ru translations');
const copy = (from, to = path.basename(from)) => fs.copyFileSync(from, 'dist/' + to);
// dist is generated. Avoid shipping stale modules or removed translations.
fs.rmSync('dist', { recursive: true, force: true });
fs.mkdirSync('dist');
if (id === 'guitarheroworldtour' || id === 'bloodborne' || id === 'maxpayne') {
  copy('info.json');
  if (id === 'guitarheroworldtour') copy('README.txt');
  copy(id === 'maxpayne' ? 'gameart.jpg' : 'gameart.png');
  for (const file of fs.readdirSync('src')) if (file.endsWith('.js')) copy('src/' + file);
} else if (id === 'spore' || id === 'sporegalacticadventures') {
  for (const file of ['game.js', 'gameart.png', 'info.json', '../spore-base/index.js', '../spore-base/modapi-launcher.png']) copy(file);
} else {
  execFileSync(process.execPath, [path.join(gdl, 'dist/cli.js'), 'build'], { stdio: 'inherit' });
  fs.rmSync('dist/index.js.map', { force: true });
  if (id !== 'watchdogs2') fs.renameSync('dist/index.js', 'dist/gdl.js');
  if (id === 'watchdogs2' || id === 'xcom') {
    const ts = createRequire(import.meta.url)(path.join(gdl, 'node_modules/typescript'));
    fs.writeFileSync('dist/hooks.js', ts.transpileModule(fs.readFileSync('src/hooks.ts', 'utf8'), {
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, esModuleInterop: true },
    }).outputText);
    for (const file of fs.readdirSync('src')) {
      if (file.endsWith('.js') && !file.endsWith('.test.js')) copy('src/' + file);
    }
  } else if (id === 'zanzarahthehiddenportal') {
    copy('src/reshade.js');
    copy('src/studio-install.js');
    // Bundle only the verified x86 DLLs used by ZanZarah.
    await createRequire(import.meta.url)(path.resolve('src/reshade.js')).bundleWrapper('dist');
    copy('../../tools/gdl-entry.js');
    for (const file of ['index.js', 'fixer.js', 'merge.js', 'resource-ids.js', 'state-hooks.js', 'state-data.js', 'save-game-config.js', 'progress.js', 'diagnostics.js', 'window.js', 'ZanWindow.cs', 'controls.js', 'ui-cache.js', 'resolution.js', 'LICENSE-Albeoris.txt']) copy('src/' + file);
  } else copy('../../tools/gdl-entry.js', 'index.js');
}
const info = JSON.parse(fs.readFileSync('dist/info.json', 'utf8'));
info.namespace = id;
if (id === 'watchdogs2') {
  info.description = 'Native Vortex support and save game management for Watch Dogs 2.';
  info.gameId = 2454;
  info.modId = 2622;
} else if (id === 'zanzarahthehiddenportal') {
  info.gameId = 3941;
  info.modId = 2745;
}
if (id === 'watchdogs2' || id === 'zanzarahthehiddenportal') {
  info.contributes = { games: { [info.id]: { nexusGameId: info.gameId, name: info.name } } };
}
fs.writeFileSync('dist/info.json', JSON.stringify(info, null, 2) + '\n');
for (const file of fs.readdirSync('../../vortex-save-page')) {
  if (/^save-.*\.js$/.test(file)) copy('../../vortex-save-page/' + file);
}
copy('../../tools/localization.js');
fs.mkdirSync('dist/locales');
for (const language of catalogs.keys()) copy('src/locales/' + language + '.json', 'locales/' + language + '.json');
if (process.argv.includes('--package')) {
  execFileSync(process.execPath, ['../../vortex-save-page/verify.js', 'dist'], { stdio: 'inherit' });
  fs.mkdirSync('out', { recursive: true });
  const archive = 'out/' + id + '-vortex-v' + info.version + '.zip';
  execFileSync('powershell.exe', ['-NoProfile', '-Command',
    'Compress-Archive -Path dist/* -DestinationPath $env:EXTENSION_ZIP -Force -ErrorAction Stop'],
    { env: { ...process.env, EXTENSION_ZIP: archive } });
  console.log(archive);
}
