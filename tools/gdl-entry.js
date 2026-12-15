'use strict';
const gdl = require('./gdl');
module.exports.default = context => register(context);
module.exports.register = register;
function register(context, saveConfig) {
  require('./localization').register(context);
  const api = context.api;
  const wrapped = Object.create(context);
  function registerModType(id, priority, supported, getPath, test, options) {
    const name = options?.name;
    context.registerModType(id, priority, supported, getPath, test, {
      ...options,
      get name() { return name && api.translate(name, { ns: api.NAMESPACE }); },
    });
  }
  Object.defineProperty(wrapped, 'registerModType', { value: registerModType });
  const result = gdl.default(wrapped);
  const info = require('./info.json');
  require('./save-game-manager').registerSaveGamePage(context, saveConfig ?? {
    folderOnly: true, gameId: info.id, gameName: info.name,
  });
  return result;
};
