import { expect, it, vi } from 'vitest';
import { join } from 'node:path';
import { EventEmitter } from 'node:events';
import { watchWindow } from './window';

it('scopes the window helper to the discovered installation and passes paths as data', () => {
  const root = join(process.cwd(), "Amy's game & mods");
  const child = Object.assign(new EventEmitter(), { unref: vi.fn() });
  const start = vi.fn(() => child);
  const warn = vi.fn();
  watchWindow(root, join(root, 'System', 'RegisterZanzarah.exe'), warn, start);
  watchWindow(root, join(root, 'Other', 'zanthp.exe'), warn, start);
  expect(start).not.toHaveBeenCalled();
  for (const name of ['Zanzarah.exe', 'zanthp.exe']) {
    watchWindow(root, join(root, 'System', name), warn, start);
  }
  expect(start).toHaveBeenCalledTimes(2);
  expect(start).toHaveBeenCalledWith(expect.any(String), expect.any(Array), expect.objectContaining({
    windowsHide: true, env: expect.objectContaining({ ZZ_ENGINE: join(root, 'System', 'zanthp.exe') }),
  }));
  expect(child.unref).toHaveBeenCalledTimes(2);
  expect(warn).not.toHaveBeenCalled();
});
