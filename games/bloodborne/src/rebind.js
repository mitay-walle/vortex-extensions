'use strict';
const fs = require('fs');
const path = require('path');

// Rebind names the physical button first. SDL maps each logical action to
// a hardware button, axis or hat. Preserve stick axes and device metadata.
const inputs = {
  south: 'a', east: 'b', west: 'x', north: 'y', leftshoulder: 'leftshoulder',
  rightshoulder: 'rightshoulder', leftstick: 'leftstick', rightstick: 'rightstick',
  start: 'start', back: 'back', touchpad: 'touchpad', dpad_up: 'dpup',
  dpad_down: 'dpdown', dpad_left: 'dpleft', dpad_right: 'dpright',
  lefttrigger: 'lefttrigger', righttrigger: 'righttrigger',
};
const actions = {
  cross: 'a', circle: 'b', square: 'x', triangle: 'y', l1: 'leftshoulder',
  r1: 'rightshoulder', l3: 'leftstick', r3: 'rightstick', options: 'start',
  touchpad: 'back', up: 'dpup', down: 'dpdown', left: 'dpleft', right: 'dpright',
  l2: 'lefttrigger', r2: 'righttrigger', none: '',
};
function parse(text, t) {
  const changes = new Map();
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.split(/[;#]/)[0].trim().toLowerCase();
    if (!line) continue;
    const [key, value, extra] = line.split('=').map((s) => s.trim());
    if (extra !== undefined || !Object.hasOwn(inputs, key) || !Object.hasOwn(actions, value))
      throw Error(t('Invalid controller-remap.ini. Check button and action names.'));
    const from = inputs[key];
    const to = key === 'touchpad' && value === 'touchpad' ? from : actions[value];
    if (from === to) changes.delete(from);
    else changes.set(from, to);
  }
  return changes;
}
function convert(mapping, changes) {
  const [guid, name, ...pairs] = mapping.split(',');
  return [guid, name, ...pairs.flatMap((pair) => {
    const [key, physical] = pair.split(':');
    if (!changes.has(key)) return [pair];
    const target = changes.get(key);
    return target ? [target + ':' + physical] : [];
  })].join(',');
}

// SDL 3.4.18 Windows mappings queried from the port's SDL3.dll.
// XInput, Xbox Raw Input and Sony HIDAPI have different physical indices.
const hat = 'dpdown:h0.4,dpleft:h0.8,dpright:h0.2,dpup:h0.1,';
const xbox = 'a:b0,b:b1,back:b6,guide:b10,leftshoulder:b4,leftstick:b8,rightshoulder:b5,rightstick:b9,start:b7,x:b2,y:b3,';
const sticks = 'leftx:a0,lefty:a1,rightx:a2,righty:a3,lefttrigger:a4,righttrigger:a5,';
const sony = 'a:b0,b:b1,back:b4,guide:b5,leftshoulder:b9,leftstick:b7,rightshoulder:b10,rightstick:b8,start:b6,x:b2,y:b3,touchpad:b11,';
function mappings() {
  const rows = [];
  function add(id, buttons) {
    rows.push(id + ',*,' + buttons + hat + 'platform:Windows,');
  }
  add('xinput', xbox + 'leftx:a0,lefty:a1,rightx:a3,righty:a4,lefttrigger:a2,righttrigger:a5,');
  for (const product of ['8e02','ea02','d102','dd02','fd02','130b','120b','000b','050b']) {
    add('030000005e040000' + product + '000000007200', xbox + sticks);
  }
  for (const product of ['c405','cc09','e60c','f20d']) {
    for (const bus of ['0300','0500']) {
      const ps5 = product === 'e60c' || product === 'f20d';
      const paddles = product === 'f20d' ? 'paddle3:b14,paddle4:b13,paddle2:b15,paddle1:b16,' : '';
      add(bus + '00004c050000' + product + '000000006800', sony + sticks + (ps5 ? 'misc1:b12,' : '') + paddles);
    }
  }
  return rows;
}
function prepare(base, env, t) {
  const ini = path.join(base, 'BBPort_Rebind', 'controller-remap.ini');
  if (!fs.existsSync(ini)) return;
  const changes = parse(fs.readFileSync(ini, 'utf8'), t);
  if (!changes.size) return;
  const key = 'SDL_GAMECONTROLLERCONFIG';
  const existing = env[key] || process.env[key] || '';
  const rows = mappings().map((row) => convert(row, changes));
  // User supplied mappings have priority over our fallback layouts.
  env[key] = [...rows, existing].join('\n');
}
module.exports = { prepare, parse, convert, mappings };
