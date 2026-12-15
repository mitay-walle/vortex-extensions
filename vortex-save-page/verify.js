'use strict';
// Run the extension entry point in a separate Node process with the host APIs
// stubbed. All relative requires must resolve inside the unpacked release.
const assert = require('node:assert/strict');
const path = require('node:path');
const Module = require('node:module');

function verify(folder) {
  require('./stage').checkBaseFiles(folder);
  const games = [], pages = [];
  let active;
  const state = () => ({ settings: { window: {} }, active });
  const api = { getState: state, store: {getState: state} };
  const host = { selectors: {activeGameId: s => s.active} };
  const context = new Proxy({
    api,
    registerGame: game => games.push(game),
    registerMainPage: (icon, title, component, options) => pages.push({ title, component, options }),
  }, {get: (obj, key) => obj[key] ?? (() => {})});
  const load = Module._load;
  try {
    Module._load = function(request, ...args) {
      if (request === 'vortex-api') return host;
      if (['react','react-bootstrap','react-redux','winapi-bindings'].includes(request)) return {};
      return load.call(this, request, ...args);
    };
    const entry = require(path.resolve(folder, 'index.js'));
    (entry.default || entry)(context);
    assert.ok(games.length, 'No game registered');
    for (const game of games) {
      active = game.id;
      const visible = pages.filter(p => /^save games$/i.test(p.title) && p.options.visible());
      assert.equal(visible.length, 1, 'Expected one Save Games page for ' + active);
      const { options, component } = visible[0];
      assert.equal(typeof component, 'function');
      assert.equal(options.group, 'per-game');
      assert.ok(options.id);
      const props = options.props();
      assert.equal(props.getSaveApi(), api, 'Save Games must retain the extension API');
      const config = props.config;
      assert.equal(config?.gameId, active);
      let base;
      require(path.resolve(folder, 'save-game-manager.js')).registerSaveGamePage({
        api, registerMainPage: (_, title, page) => { base = page; },
      }, config);
      assert.equal(component, base, 'Register the shared Save Games component directly');
      active = '__unrelated__';
      assert.equal(options.visible(), false);
      console.log('Verified', game.id, options.id);
    }
  } finally { Module._load = load; }
}
if (require.main === module) verify(process.argv[2]);
module.exports = verify;
