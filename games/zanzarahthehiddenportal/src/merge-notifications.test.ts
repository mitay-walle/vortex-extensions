import { expect, it, vi } from 'vitest';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
const { register } = createRequire(import.meta.url)('./merge.js');

it('reuses the merge error until the affected profile deploys successfully', async () => {
  const stage = mkdtempSync(join(tmpdir(), 'zan-notify-'));
  try {
    const gameId = 'zanzarahthehiddenportal';
    const profiles = { a: { id: 'a', gameId }, b: { id: 'b', gameId }, c: { id: 'c', gameId: 'other' } };
    const hooks: Record<string, (id: string) => Promise<void>> = {};
    const api = {
      getState: () => ({ persistent: { profiles, mods: {} } }),
      onAsync: (event: string, fn: typeof hooks[string]) => { hooks[event] = fn; },
      sendNotification: vi.fn(), dismissNotification: vi.fn(),
    };
    const registerMerge = vi.fn();
    register({ api, once: (fn: () => void) => fn(), registerMerge },
      { installPathForGame: () => stage },
      { sortMods: async () => { throw Error('Sequence base changed 2'); } }, String);
    const [match, merge] = registerMerge.mock.calls[0];
    const dir = join(stage, 'one', 'Configs', 'ZanMerge');
    mkdirSync(dir, { recursive: true });
    const file = join(dir, 'one.json');
    writeFileSync(file, JSON.stringify({ version: 1, modId: 'one',
      database: { lang: 'en', changes: [{ db: 3, uid: '82C63C12', key: 'priceA', expected: 7, value: 9 }] } }));
    for (let i = 0; i < 2; i++) {
      await hooks['will-deploy']('a');
      expect(match({ id: gameId }, { path: stage }).filter(file)).toBe(true);
      await expect(merge(file, stage)).rejects.toThrow('Sequence base changed 2');
    }
    expect(api.sendNotification.mock.calls.map(([n]) => n.id)).toEqual(['zan-merge-a', 'zan-merge-a']);
    expect(api.dismissNotification).not.toHaveBeenCalled();
    await hooks['did-deploy']('b');
    await hooks['did-deploy']('c');
    expect(api.dismissNotification.mock.calls).toEqual([['zan-merge-b']]);
    await hooks['did-deploy']('a');
    expect(api.dismissNotification).toHaveBeenLastCalledWith('zan-merge-a');
  } finally {
    rmSync(stage, { recursive: true, force: true });
  }
});
