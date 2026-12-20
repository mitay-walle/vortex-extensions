import { expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

it('links the packaged extension to the ZanZarah game and its Modding Tools listing', () => {
  const info = JSON.parse(readFileSync(join(import.meta.dirname, '../dist/info.json'), 'utf8'));
  expect(info.id).toBe('zanzarahthehiddenportal');
  expect(info.gameId).toBe(3941);
  expect(info.modId).toBe(2745);
  expect(info.contributes.games[info.id]).toMatchObject({
    nexusGameId: info.gameId,
    name: 'ZanZarah: The Hidden Portal',
  });
});
