'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

test('shared save details keep the Watch Dogs 2 layout and resize controls', () => {
  const source = fs.readFileSync(require.resolve('./save-game-manager'), 'utf8');
  assert.match(source, /const tableLayout = e\(SaveTableWithDetails, \{ tableElement, t \}\)/);
  let width;
  const refs = [{current: {clientWidth: 1000}}, {current: null}];
  let index;
  const react = {
    createElement: (type, props, ...children) => ({type, props, children}),
    useState(initial) { return [width ??= initial, value => { width = value; }]; },
    useRef() { return refs[index++]; },
  };
  const Panel = vm.runInNewContext(source + '\nSaveTableWithDetails', {
    module: {exports: {}},
    require: id => id === 'react' ? react : {},
  });
  const table = {};
  const render = () => {
    index = 0;
    const view = Panel({tableElement: table, t: label => label});
    const [style, content, handle] = view.children;
    assert.equal(content, table);
    assert.equal(view.props.style['--save-pane-width'], width + '%');
    const css = style.children[0];
    assert.match(css, /--save-pane-space: 0px/);
    assert.match(css, /\.closed:not\(:empty\)\) \{\s*--save-pane-space: 24px/);
    assert.match(css, /\.open:not\(:empty\)\) \{\s*--save-pane-space: var\(--save-pane-width\)/);
    assert.match(css, /\.table-main-pane \{[^}]*overflow: auto/);
    assert.equal(handle.props.role, 'separator');
    assert.equal(handle.props['aria-valuenow'],width);
    return handle.props;
  };
  const press = key => render().onKeyDown({key, preventDefault() {}});
  const handle = render();
  assert.equal(width,28);
  press('ArrowLeft');
  assert.equal(width,30);
  press('ArrowRight');
  assert.equal(width,28);
  let captured;
  const currentTarget = {setPointerCapture: id => { captured=id; }, hasPointerCapture: id => captured===id};
  const move = clientX => render().onPointerMove({currentTarget, pointerId:1, clientX});
  handle.onPointerDown({isPrimary:true, button:0, pointerId:1, currentTarget, clientX:720});
  move(620);
  assert.equal(width,38);
  move(100);
  assert.equal(width,60);
  move(980);
  assert.equal(width,20);
  handle.onLostPointerCapture();
});
