'use strict';
const fs = require('fs');
const path = require('path');
const params = require('./params');

const slots = { HD: 'HEAD', BD: 'CHEST', AM: 'GLOVES', LG: 'LEGS' };
const cosmetic = /^(?:equipModelId|equipModelGender|faceScale[MF]_(?:Scale|Max)[XZ]|invisibleFlag\d\d)$/;
function check(ok) {
  if (!ok) throw Error('Invalid appearance data');
}
function parse(text) {
  const values = new Map();
  for (const raw of text.split('\n')) {
    const line = raw.split('#')[0].trim();
    if (!line) continue;
    const [, id, key, value] = /^row\.(\d+|[A-Z]+_ID)\.(\w+)\s*=\s*(-?\d+(?:\.\d+)?)$/.exec(line) || [];
    check(id && cosmetic.test(key));
    if (!values.has(id)) values.set(id, new Map());
    check(!values.get(id).has(key));
    values.get(id).set(key, value);
  }
  return values;
}

function catalogue(text) {
  const pieces = new Map();
  const [index, ...looks] = text.replace(/\r/g, '').split('# --- LOOK: ');
  for (const [, id, model, name] of index.matchAll(/^(\d+) +(\w+) +(?:M \/ F|Unisex) +(.+)$/gm)) {
    const slot = model.slice(0, 2);
    const block = looks.find(s => s.startsWith(name + ' | Model: ' + model + ' '));
    check(block && slots[slot] && !pieces.has(name) && pieces.size < 256);
    const fields = parse(block.slice(block.indexOf('\n') + 1)).get(slots[slot] + '_ID');
    check(fields && Number(fields.get('equipModelId')) === Number(model.slice(5)));
    pieces.set(name, { id, slot, model, fields });
  }
  check(pieces.size > 0);
  return pieces;
}

async function install(list, dir, game, choose, t) {
  const files = list.filter(f => f.leaf.toLowerCase() === 'equipparamprotector.toml');
  if (!files.length || !dir || !game) return;
  const read = f => {
    const file = path.join(dir, f.name);
    check(fs.statSync(file).size < 1024 * 1024);
    return fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, '');
  };
  const error = () => Error(t('Cannot import {{path}}. Check the armour IDs and cosmetic fields.', { path: files[0].name }));
  let changes, pieces;
  try {
    check(files.length === 1);
    changes = parse(read(files[0]));
    if (!changes.size) pieces = catalogue(read(list.find(f => f.leaf === 'Armor_IDs_Reference.txt')));
  } catch { throw error(); }
  if (pieces) {
    if (!choose?.multiple) throw Error(t('Select one version interactively or repack one option.'));
    const skip = t('No change');
    const questions = Object.keys(slots).flatMap(slot => {
      const options = [skip, ...[...pieces.keys()].filter(name => pieces.get(name).slot === slot)];
      return ['Equipped item', 'Appearance'].map(label => ({
        slot: slot.toLowerCase(), options, label: t(label), kind: 'transmog',
      }));
    });
    const details = name => {
      const item = pieces.get(name);
      return {
        description: t('Choose the item you wear and its new appearance in the same slot. Stats and icons stay unchanged.'),
        files: item ? ['EquipParamProtector · ' + item.id, item.model, params.relative] : [],
      };
    };
    const answers = await choose.multiple(questions, details, dir);
    for (let i = 0; i < questions.length; i += 2) {
      const [from, to] = answers.slice(i, i + 2);
      if (from === skip && to === skip) continue;
      if (from === to || !pieces.has(from) || !pieces.has(to) || pieces.get(from).slot !== pieces.get(to).slot)
        throw error();
      changes.set(pieces.get(from).id, pieces.get(to).fields);
    }
  }
  try {
    check(changes.size && changes.size <= 256);
    const base = params.archive(fs.readFileSync(path.join(game, 'dvdroot_ps4', params.relative)));
    const tables = base.files.map(f => f.buf);
    const index = base.files.findIndex(f => f.buf.toString('latin1', 12, 44).split('\0')[0].trim() === 'EQUIP_PARAM_PROTECTOR_ST');
    const { map, width } = params.rows(tables[index]);
    const csv = require('./param-csv');
    const columns = csv.columns(tables[index], width);
    const models = new Map();
    const offset = columns.get('equipModelId').range[0][0];
    for (const [id, row] of map) {
      const slot = ['headEquip', 'bodyEquip', 'armEquip', 'legEquip'].find(key => {
        const [at, mask] = columns.get(key).range[0];
        return row.data[at] & mask;
      });
      if (slot) models.set(id, slot + '/' + row.data.readUInt16LE(offset));
    }
    for (const [id, fields] of changes) {
      const row = map.get(id + '/0');
      check(row && !map.has(id + '/1') && fields.has('equipModelId'));
      const slot = models.get(id + '/0')?.split('/')[0];
      check(slot && [...models.values()].includes(slot + '/' + fields.get('equipModelId')));
      for (const [key, value] of fields) csv.write(row.data, columns.get(key), value);
    }
    return { instructions: [{ type: 'generatefile', destination: params.relative, data: params.pack(base, tables) }] };
  } catch { throw error(); }
}
module.exports = { install, parse, catalogue };
