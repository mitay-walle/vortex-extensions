'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const Module = require('node:module');

test('Save Games renders with a host context that has no extension API', t => {
  const dir = process.env.VORTEX_REACT_DIR;
  const react = dir ? require(path.join(dir, 'react')) : {
    createElement: (type, props, ...children) => ({ type, props, children }),
    useState: initial => [initial, () => {}], useRef: current => ({ current }),
    useMemo: fn => fn(), useCallback: fn => fn, useEffect() {},
  };
  const render = dir && require(path.join(dir, 'react-dom/server')).renderToStaticMarkup;
  const state = { settings: { window: {} }, persistent: {} };
  const body = ({children}) => children;
  const host = {
    MainPage: Object.assign(body, { Header:body, Body:body }), IconBar:body, Icon:body, Table:() => null,
    selectors:{activeProfile:()=>undefined, installPathForGame:()=>undefined},
    util:{getVortexPath:()=>'.'},
  };
  const load = Module._load;
  t.mock.method(Module, '_load', function(name,...args) {
    if (name === 'react') return react;
    if (name === 'react-redux') return {useSelector: selector => selector(state)};
    if (name === 'react-bootstrap') return {Alert:body};
    if (name === 'vortex-api') return host;
    return load.call(this,name,...args);
  });
  const folder = process.env.SAVE_PAGE_DIST || path.resolve(__dirname,'../games/zanzarahthehiddenportal/dist');
  const config = require(path.join(folder,'save-game-config'))(()=>'.',async()=>{});
  const api = {NAMESPACE:config.gameId, getState:()=>state};
  let page;
  const context = {api,registerMainPage:(_,title,component,options)=>{page={component,options};}};
  require(path.join(folder,'save-game-manager')).registerSaveGamePage(context,config);
  for (const language of ['ru','en']) {
    const catalog = require(path.join(folder,'locales',language+'.json'));
    const labels = [];
    api.translate = (key,options) => {
      if (options.ns === api.NAMESPACE) labels.push(key);
      return catalog[key] || key;
    };
    for (const modern of [true,false]) {
      state.settings.window.useModernLayout = modern;
      labels.length = 0;
      // The extension API must survive even if the host supplies its own context.
      const props = {...page.options.props(),context:{},active:true,pageId:page.options.id};
      const output = render ? render(react.createElement(page.component, props)) : JSON.stringify(page.component(props));
      assert.ok(labels.includes('PC') && labels.includes('Save Games'));
      assert.ok(output.includes(catalog['Save Games']));
      if (render) assert.match(output,/save-table-with-details/);
    }
  }
});
