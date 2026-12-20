'use strict';
const fs = require('fs/promises');
const path = require('path');

// Keep a single source byte-identical. Only inspect competing game-data files.
module.exports = function registerOverlay(context, t, directory, pattern, merge) {
  context.registerMerge(
    game => game.id === 'bloodborne' ? { filter: file => pattern.test(file), baseFiles: () => [] } : undefined,
    async (input, folder) => {
      const { selectors, log } = require('vortex-api');
      const relative = path.join(directory, input.match(pattern)[1]);
      const output = path.join(folder, relative);
      const game = selectors.discoveryByGame(context.api.getState(), 'bloodborne').path;
      await fs.mkdir(path.dirname(output), { recursive: true });
      try {
        await fs.copyFile(input, output, require('fs').constants.COPYFILE_EXCL);
        return;
      } catch (e) {
        if (e.code !== 'EEXIST') throw e;
      }
      const [original, previous, incoming] = await Promise.all(
        [path.join(game, 'dvdroot_ps4', relative), output, input].map(async file => {
          try { return await fs.readFile(file); }
          catch (e) {
            if (e.code !== 'ENOENT' || file === output || file === input) throw e;
          }
        }),
      );
      let result;
      try {
        if (!original) throw Error('Missing original game file');
        result = merge(original, previous, incoming);
      } catch (e) {
        log('warn', 'Bloodborne ' + directory + ' layout unsupported', { input, error: e.message });
        context.api.sendNotification({
          id: 'bloodborne-' + directory + '-layout', type: 'warning',
          message: t('Cannot merge {{path}}. The last file takes priority.', { path: relative }),
        });
        result = { file: incoming };
      }
      // Vortex already shows whole-file winners. Avoid one extra toast per
      // map when a large patch supplies the complete winning binder.
      if (result.conflicts && result.file !== incoming) context.api.sendNotification({
        id: 'bloodborne-overlap-' + relative, type: 'info',
        message: t('Overlaps in {{path}} ({{count}}). The later mod wins each overlap.', {
          path: relative, count: result.conflicts,
        }),
      });
      await fs.writeFile(output, result.file);
      log('info', 'Bloodborne ' + directory, { relative, count: result.count, conflicts: result.conflicts });
    },
    '',
  );
};
