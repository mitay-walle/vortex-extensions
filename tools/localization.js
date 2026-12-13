'use strict';
const fs = require('node:fs');
const path = require('node:path');

function placeholders(text) {
  return (text.match(/{{[^{}]+}}/g) || []).sort().join('|');
}

function readCatalogs(dir, report) {
  const catalogs = new Map();
  const files = fs.readdirSync(dir).filter(name => name.endsWith('.json')).sort();
  for (const file of ['en.json', ...files.filter(name => name !== 'en.json')]) {
    try {
      const language = Intl.getCanonicalLocales(file.slice(0, -5))[0];
      if (language + '.json' !== file) throw Error('Use ' + language + '.json');
      const data = JSON.parse(fs.readFileSync(path.join(dir, file), 'utf8').replace(/^\uFEFF/, ''));
      if (!data || Object.getPrototypeOf(data) !== Object.prototype) throw Error('Expected a JSON object');
      const valid = Object.create(null);
      const english = catalogs.get('en');
      for (const [key, value] of Object.entries(data)) {
        if ((key !== 'Cancel' && value === data.Cancel && ['Install', 'Continue', 'Import', 'Download', 'Run setup', 'Move to Trash', 'Selected save', 'Whole folder', 'Profile only', 'To game'].includes(key)) ||
            !key.trim() || Object.hasOwn(Object.prototype, key) ||
            typeof value !== 'string' || !value.trim() ||
            (english ? !Object.hasOwn(english, key) : value !== key) ||
            placeholders(key) !== placeholders(value)) {
          report(file + ': invalid key, value or placeholders: ' + key);
        } else valid[key] = value;
      }
      if (english) {
        for (const key of Object.keys(english)) {
          if (!Object.hasOwn(data, key)) report(file + ': missing: ' + key);
        }
      }
      catalogs.set(language, valid);
    } catch (error) {
      report(file + ': ' + error.message);
    }
  }
  return catalogs;
}

// Vortex enables the extension API after init. i18next handles language changes,
// regional fallback and interpolation using the same instance as the host.
function register(context) {
  context.once(() => {
    const api = context.api;
    const i18n = api.getI18n?.();
    if (!i18n) return;
    const warn = msg => console.warn('[' + api.NAMESPACE + '] ' + msg);
    try {
      for (const [language, resources] of readCatalogs(path.join(__dirname, 'locales'), warn)) {
        i18n.addResourceBundle(language, api.NAMESPACE, resources, true, true);
      }
    } catch (error) {
      warn(error.message);
    }
  });
}

module.exports = { readCatalogs, register };
