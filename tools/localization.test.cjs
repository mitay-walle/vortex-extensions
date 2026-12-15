const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const i18next = require('i18next');

test('third language, regional fallback, broken files and placeholders', async t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'vortex-translation-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  fs.copyFileSync(require.resolve('./localization'), path.join(dir, 'localization.js'));
  const { readCatalogs, register } = require(path.join(dir, 'localization.js'));
  const locales = path.join(dir, 'locales');
  fs.mkdirSync(locales);
  const write = (name, data) => fs.writeFileSync(path.join(locales, name + '.json'), data);
  write('en', '{"Hello {{name}}":"Hello {{name}}","Save":"Save","File":"File"}');
  write('pt', '{"Hello {{name}}":"Olá {{name}}","Save":"Salvar"}');
  write('pt-BR', '{"Hello {{name}}":"Oi {{typo}}","Save":"Gravar","Other":"Outro"}');
  write('de', '{');
  const errors = [];
  readCatalogs(locales, e => errors.push(e));
  for (const fragment of ['missing: File','de.json','Hello {{name}}','Other']) {
    assert.ok(errors.some(e => e.includes(fragment)));
  }
  const i18n = i18next.createInstance();
  await i18n.init({ lng: 'pt-BR', fallbackLng: 'en', nsSeparator: ':::', keySeparator: '::' });
  const warn = t.mock.method(console, 'warn', () => {});
  register({ once: fn => fn(), api: { NAMESPACE: 'demo', getI18n: () => i18n } });
  assert.equal(warn.mock.callCount(), errors.length);
  const translate = key => i18n.t(key, { ns: 'demo', replace: { name: 'Ana' } });
  assert.equal(translate('Save'), 'Gravar');
  assert.equal(translate('Hello {{name}}'), 'Olá Ana');
  assert.equal(translate('File'), 'File');
  await i18n.changeLanguage('de');
  assert.equal(translate('Hello {{name}}'), 'Hello Ana');
});

test('each built extension registers its own resources after initialization', async t => {
  const Module = require('node:module');
  const load = Module._load;
  const mocks = new Set(['vortex-api', '@nexusmods/vortex-api', 'react', 'react-bootstrap', 'winapi-bindings']);
  t.mock.method(Module, '_load', function (name, ...args) {
    return mocks.has(name) ? { selectors: {}, util: {}, fs: {} } : load.call(this, name, ...args);
  });
  const i18n = i18next.createInstance();
  await i18n.init({ lng: 'ru', fallbackLng: 'en', nsSeparator: ':::', keySeparator: '::' });
  for (const id of require('./game-ids.cjs')) {
    const dist = path.resolve('games', id, 'dist');
    const ns = require(path.join(dist, 'info.json')).namespace;
    assert.equal(ns, id);
    const callbacks = [], types = [];
    const api = { NAMESPACE: ns, getI18n: () => i18n, translate: i18n.t.bind(i18n), onAsync() {} };
    const context = {
      api, once: fn => callbacks.push(fn), registerModType: (...args) => types.push(args[5]),
      registerTest() {}, registerAction() {}, registerStartHook() {}, registerGame() {}, registerInstaller() {}, registerMerge() {}, registerMainPage() {},
    };
    require(path.join(dist, 'index.js')).default(context);
    assert.equal(i18n.hasResourceBundle('ru', ns), false);
    for (const callback of callbacks) callback();
    for (const lang of ['en', 'ru']) assert.ok(i18n.hasResourceBundle(lang, ns), id);
    const ru = require(path.join(dist, 'locales/ru.json'));
    const key = Object.keys(ru).find(k => !k.includes('{{'));
    assert.equal(i18n.t(key, { ns }), ru[key]);
    if (ru['Game Folder']) assert.equal(types[0].name, 'Папка игры');
  }
});

test('translated install and cancel labels preserve the original folder choice', async () => {
  const { installerOptions } = require('../games/watchdogs2/dist/integration');
  const i18n = i18next.createInstance();
  await i18n.init({ lng: 'ru', fallbackLng: 'en', nsSeparator: ':::', keySeparator: '::' });
  const api = {
    NAMESPACE: 'watchdogs2', translate: i18n.t.bind(i18n), getI18n: () => i18n,
    showDialog: async (_, title, content, buttons) => {
      assert.equal(title, 'Выберите вариант мода для Watch Dogs 2');
      assert.deepEqual(buttons.map(b => b.label), ['Отмена', 'Установить']);
      assert.equal(content.choices[1].text, 'Folder B');
      return { action: buttons[1].label, input: { folder1: true } };
    },
  };
  require('../games/watchdogs2/dist/localization').register({ once: fn => fn(), api });
  class UserCanceled extends Error {}
  const options = installerOptions(api, { SevenZip: class {}, UserCanceled }, false);
  assert.equal(await options.choose(['Folder A', 'Folder B']), 'Folder B');
  api.showDialog = async () => ({ action: 'Отмена', input: { folder0: true } });
  await assert.rejects(options.choose(['Folder A', 'Folder B']), UserCanceled);
});
