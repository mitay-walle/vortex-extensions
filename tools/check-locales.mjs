import { readdirSync, readFileSync } from 'node:fs';
import { readCatalogs } from './localization.js';
import games from './game-ids.cjs';
for (const game of games) {
  const catalogs = readCatalogs('games/' + game + '/src/locales', message => {
    console.error(game + '/' + message);
    process.exitCode = 1;
  });
  if (!Object.keys(catalogs.get('en') || {}).length || !catalogs.has('ru')) {
    console.error(game + ': English and Russian are required');
    process.exitCode = 1;
  }
  const src = 'games/' + game + '/src/';
  const files = readdirSync(src).filter(f => /\.(js|ts)$/.test(f) && !f.includes('.test.')).map(f => src + f);
  if (game === 'spore' || game === 'sporegalacticadventures') files.push('games/spore-base/index.js');
  const english = catalogs.get('en') || {};
  if (english['Move to Trash']) files.push('vortex-save-page/save-game-manager.js');
  for (const file of files) {
    const source = readFileSync(file, 'utf8');
    for (const [, raw] of source.matchAll(/\bt\((?:api, )?'((?:\\.|[^'\\\n])*)'/g)) {
      const key = raw.replaceAll('\\\\', '\\').replaceAll("\\'", "'");
      if (key.startsWith('Automatic backup and restore') && english['Move to Trash']) continue;
      if (!Object.hasOwn(english, key)) {
        console.error(game, file, 'missing English key', key);
        process.exitCode = 1;
      }
    }
  }
  console.log(game, Object.keys(catalogs.get('en') || {}).length, [...catalogs.keys()].join(', '));
}
