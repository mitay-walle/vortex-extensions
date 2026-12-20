'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { install } = require('./src/installer');
const { apply } = require('./src/presets');
const order = require('./src/order');
const params = require('./src/params');
const t = (k) => k;
test('armour transmog limits TOML to cosmetic changes and pairs the reference with its slot', () => {
  const { parse, catalogue } = require('./src/transmog');
  const ref = '340000  HD_M_9100    M / F    Hood\r\r\n# --- LOOK: Hood | Model: HD_M_9100 (male/female) ---\n' +
    'row.HEAD_ID.equipModelId = 9100\nrow.HEAD_ID.invisibleFlag10 = 1';
  assert.equal(catalogue(ref).get('Hood').fields.get('invisibleFlag10'), '1');
  assert.throws(() => catalogue(ref.replaceAll('HEAD_ID', 'CHEST_ID')));
  assert.throws(() => parse('row.340000.weight = 1'));
  assert.throws(() => parse('row.340000.equipModelId = 1\nrow.340000.equipModelId = 2'));
  assert.equal(parse('row.340000.equipModelId = 3200 # helmet').get('340000').get('equipModelId'), '3200');
});
test('BBPort debug validation receives both raw font files without moving the originals', async ctx => {
  const dir = fs.mkdtempSync(path.join(require('os').tmpdir(), 'bb-fonts-'));
  ctx.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  fs.mkdirSync(path.join(dir, 'adhoc/font'), { recursive: true });
  const files = ['adhoc/font/DbgFont14h.ccm', 'adhoc/font/DbgFont14h.tpf'];
  for (const f of files) fs.writeFileSync(path.join(dir, f), f);
  const result = await install(files, undefined, t, dir);
  assert.equal(result.instructions.length, 4);
  for (const f of files) {
    const raw = result.instructions.find(i => i.destination === path.normalize(f.slice(6)));
    assert.equal(raw.data.toString(), f);
  }
});
test('debug resources, plural drawparams and packed files keep only runtime destinations', async () => {
  const files = ['adhoc/GUIShader/test.ppo', 'adhoc/FontShader/a.vpo', 'adhoc/font/DbgFont14h.tpf',
    'adhoc/font/a.ccm', 'adhoc/shader/GXFfxShader.shaderbnd', 'adhoc/Yebis2ParamFile.filterparam',
    'param/drawparams/default_drawparam.parambnd.dcx', 'param/drawparams/m21.gparambnd.dcx',
    'param/drawparams/default.gparam.dcx', 'parts/body.partsbnd.dcx'];
  const result = await install([...files, 'adhoc/evil.dll', 'adhoc/other/a.tpf', 'adhoc/font/extra/a.ccm',
    'parts/body-partsbnd-dcx/body.flver', 'chr/c0000-anibnd-dcx-wanibnd/chr/a.chrbnd.dcx',
    'parts/body-partsbnd-dcx/_witchy-bnd4.xml', 'backup/adhoc/font/a.ccm', 'eboot.bin']
    .map(f => 'pack/dvdroot_ps4/' + f));
  assert.deepEqual(result.instructions.map(i => i.destination).sort(),
    files.map(f => path.normalize(f.replace('drawparams/', 'drawparam/'))).sort());
});
test('WitchyBND keeps its assets outside game data', async () => {
  const files = ['WitchyBND.exe', 'Assets/Paramdex.zip', 'Assets/Templates/TAE.Template.BB.xml'];
  const result = await install([...files.map(f => 'tool/' + f), 'other.exe']);
  assert.deepEqual(result.instructions.filter(i => i.type === 'copy').map(i => i.destination),
    files.map(f => path.join('tools', 'Vortex', 'WitchyBND', f)));
});
test('explicit language corrections can restore original strings without reverting other rows', () => {
  const { combine } = require('./src/messages');
  const base = new Map([[115110, 'Polaco'], [10, 'A']]);
  const swap = new Map([[115110, 'Pulir'], [10, 'B']]);
  const result = combine(base, swap, base, null, new Set([115110]));
  assert.deepEqual([...result.rows], [[115110, 'Polaco'], [10, 'B']]);
  assert.equal(result.conflicts, 1);
  assert.deepEqual(combine(base, base, swap).rows, swap);
});
test('Americas reads literal pairs, translates PC additions only and rejects unknown scripts', async ctx => {
  const { translations, apply } = require('./src/americas');
  const pairs = translations("$script:PortTranslations = @(\n@('Game''s', 'Juego'),\n" +
    '@("Line\x60nTwo", "Línea\x60nDos")\n)');
  assert.equal(pairs.get('Line\nTwo'), 'Línea\nDos');
  const rows = new Map([[115106, 'Latino'], [115105, 'España'], [42, 'Existing']]);
  apply(200, rows, new Map([[42, "Game's"], [43, "Game's"], [44, null]]), pairs);
  assert.equal(rows.get(115105), 'Latino');
  assert.equal(rows.get(42), 'Existing');
  assert.equal(rows.get(43), 'Juego');
  assert.equal(rows.get(44), null);
  assert.throws(() => translations('$script:PortTranslations = @(\nInvoke-Expression\n)'));
  const dir = tmp(ctx);
  const script = 'Americas_Language_Pack.ps1';
  fs.writeFileSync(path.join(dir, script), Buffer.alloc(72435));
  await assert.rejects(install([script], null, t, dir, null, dir), /Americas Language Pack/);
});
test('variant picker uses the fewest columns that fit and resets on resize', () => {
  const { fitColumns } = require('./src/variant-dialog');
  const style = {};
  const list = {
    firstElementChild: { style }, style: {}, closest: () => null,
    ownerDocument: { defaultView: { innerHeight: 602 } },
    offsetWidth: 680, scrollWidth: 680, clientWidth: 680, scrollTop: 0,
    get clientHeight() { return parseInt(this.style.maxHeight, 10); },
    get scrollHeight() { return Math.ceil(this.height / Number(style.columnCount)); },
  };
  for (const [height, columns] of [[400, 1], [401, 2], [801, 3], [1201, 4], [3000, 4], [100, 1]]) {
    list.height = height;
    fitColumns(list);
    assert.equal(Number(style.columnCount), columns);
  }
  list.height = 2000;
  list.offsetWidth = 350;
  fitColumns(list);
  assert.equal(style.columnCount, '2');
  assert.ok(list.scrollHeight > list.clientHeight);
});
test('variant details stay inside each folder, with shared media fallback and no media installed', async ctx => {
  const dir = tmp(ctx);
  const list = ['Blue/parts/bd_m_1600.partsbnd.dcx', 'Red/parts/bd_m_1600.partsbnd.dcx',
    'Blue/Preview.JPG', 'Blue/description.txt', 'Red/preview.svg', 'readme.txt', 'cover.png'];
  for (const name of list) {
    fs.mkdirSync(path.dirname(path.join(dir, name)), { recursive: true });
    fs.writeFileSync(path.join(dir, name), name);
  }
  const choose = () => assert.fail('Expected a preview');
  choose.multiple = async (questions, details) => {
    assert.equal(questions.length, 1);
    assert.match(details('Blue').image, /Blue\/Preview\.JPG$/);
    assert.equal(details('Blue').description, 'Blue/description.txt');
    assert.match(details('Red').image, /cover\.png$/);
    assert.equal(details('Red').description, 'readme.txt');
    assert.deepEqual(details('Red').files, [path.join('parts', 'bd_m_1600.partsbnd.dcx')]);
    return ['Red'];
  };
  const result = await install(list, choose, t, dir);
  assert.deepEqual(result.instructions.map(r => r.source), [list[1]]);
});
test('Distinct replacement sets offer one choice without backups, preserving both body types', async () => {
  const set = (name, id) => ['am', 'bd', 'hd', 'lg'].flatMap(part => ['m', 'f'].map(
    gender => 'Knight/' + name + '/parts/' + part + '_' + gender + '_' + id + '.partsbnd.dcx'));
  const files = [...set('Bone Ash Set', 1600), ...set('Cainhurst Set', 3200),
    ...set('zbackup/Bone Ash Set Backup', 1600), ...set('Cainhurst Set Backup', 3200)];
  for (const index of [0, 1]) {
    const result = await install(files, async (choices, source, equipment) => {
      assert.equal(equipment, true);
      assert.deepEqual(choices, ['Knight/Bone Ash Set', 'Knight/Cainhurst Set']);
      return choices[index];
    });
    assert.equal(result.instructions.length, 8);
    assert.ok(result.instructions.every(x => x.source.includes(index ? '3200' : '1600')));
  }
  await assert.rejects(install(files), /interactively/);
  await assert.rejects(install(files, async () => undefined), /No version/);
});
test('Independent choices for weapon and outfit retain common files and ignore backup directories', async () => {
  const list = ['red/parts/bd_m_1600.partsbnd.dcx', 'blue/parts/bd_m_1600.partsbnd.dcx',
    'long/parts/wp_a_1060.partsbnd.dcx', 'short/parts/wp_a_1060.partsbnd.dcx',
    'base/menu/title.tpf.dcx', 'zBackup/parts/wp_a_1060.partsbnd.dcx'];
  const prompts = [];
  const result = await install(list, async options => {
    prompts.push(options);
    return options.find(name => ['blue', 'long'].includes(name));
  });
  assert.deepEqual(prompts, [['red', 'blue'], ['long', 'short']]);
  assert.deepEqual(result.instructions.map(r => r.source), [list[1], list[2], list[4]]);
  const choose = () => assert.fail('Unexpected sequential prompt');
  choose.multiple = async questions => {
    assert.deepEqual(questions.map(q => q.kind), ['armour', 'weapon']);
    assert.equal(questions[0].slot, 'bd');
    assert.deepEqual(questions[1].options, ['long', 'short']);
    return ['blue', 'short'];
  };
  const combined = await install(list, choose);
  assert.deepEqual(combined.instructions.map(r => r.source), [list[1], list[3], list[4]]);
  choose.multiple = async questions => {
    assert.deepEqual(questions[1].options, ['Style 1', 'Style 2', 'Style 10']);
    assert.equal(questions[1].slot, 'hd');
    return questions.map(q => q.options[0]);
  };
  await install([list[0], list[1], ...[1, 10, 2].map(n => 'Style ' + n + '/parts/hd_m_1600.partsbnd.dcx')], choose);
  choose.multiple = async () => ['blue'];
  await assert.rejects(install(list, choose), /No version/);
  const related = async choices => choices[0];
  related.multiple = questions => {
    assert.equal(questions.length, 1);
    return ['red'];
  };
  const dependent = await install([list[0], list[1], list[2].replace('long', 'blue'), list[3]], related);
  assert.deepEqual(dependent.instructions.map(r => r.source), [list[0], list[3]]);
  await assert.rejects(install([list[0], list[1], list[0]], async x => x[0]), /Duplicate/);
});
test('drawparam variants resolve the largest shared group before partial overlaps', async () => {
  const files = ['A/param/drawparam/a.gparam.dcx', 'B/param/drawparam/a.gparam.dcx',
    ...['A', 'B', 'C'].map(n => n + '/param/drawparam/b.gparam.dcx'),
    'C/drawparam/param/s_template.gparam.dcx', 'C/drawparam/param/m21_00_0000.gparambnd.dcx'];
  const prompts = [];
  const result = await install(files, options => { prompts.push(options); return 'C'; });
  assert.deepEqual(prompts, [['A', 'B', 'C']]);
  assert.deepEqual(result.instructions.map(i => i.destination.replaceAll('\\', '/')),
    ['param/drawparam/b.gparam.dcx', 'param/drawparam/s_template.gparam.dcx',
      'param/drawparam/m21_00_0000.gparambnd.dcx']);
});
test('only the linked Bloodborne download can supply a Nexus cover', () => {
  const { downloadInfo } = require('./src/variant-details');
  const mod = { domain_name: 'bloodborne', mod_id: 102, contains_adult_content: false,
    picture_url: 'https://staticdelivery.nexusmods.com/mods/2708/images/102/102-123.png' };
  const state = { persistent: { mods: { bloodborne: { test: { archiveId: 'zip' } } },
    downloads: { files: { zip: { modInfo: { nexus: { modInfo: mod } } } } } } };
  assert.equal(downloadInfo(state, 'test.installing').cover, mod.picture_url);
  assert.equal(downloadInfo(state, 'other.installing').cover, undefined);
  mod.mod_id = 103;
  assert.equal(downloadInfo(state, 'test.installing').cover, undefined);
  mod.mod_id = 102;
  mod.contains_adult_content = true;
  assert.equal(downloadInfo(state, 'test.installing').cover, undefined);
});
test('Menu TPF preserves additions and texture metadata, isolates overlapping edits', () => {
  const { read, merge, encode } = require('./src/textures');
  const header = Buffer.alloc(76);
  header.write('DCX'); header.write('DFLT', 40); header.write('DCA', 68);
  const make = values => encode(header, new Map(Object.entries(values).map(([name, value]) => {
    const meta = Buffer.alloc(28);
    meta.writeUInt16LE(value, 4);
    return [name, { data: Buffer.alloc(8, value), meta }];
  })));
  const base = make({ a: 1, b: 2 });
  const left = make({ a: 3, b: 2, c: 4 });
  const right = make({ a: 5, b: 6, d: 7 });
  for (const [x, y, winner] of [[left, right, 5], [right, left, 3]]) {
    const result = merge(base, x, y);
    assert.equal(result.conflicts, 1);
    const rows = [...read(result.file).rows.values()];
    assert.deepEqual(rows.map(e => e.data[0]), [winner, 6, 4, 7]);
    assert.deepEqual(rows.map(e => e.meta.readUInt16LE(4)), [winner, 6, 4, 7]);
  }
  assert.throws(() => merge(base, left, make({ b: 3 })), /TPF/);
  assert.throws(() => make({ a: 2, A: 3 }), /TPF/);
});
test('Generated prompt overlay follows launcher selection and protects local edits', () => {
  const { sync, generated } = require('./src/prompts');
  const { read, encode } = require('./src/textures');
  const dir = fs.mkdtempSync(path.join(require('os').tmpdir(), 'bb-ui-'));
  const game = path.join(dir, 'game'), base = path.join(dir, 'bbport-windows');
  const mod = 'Xbox 360 Prompts (Elden Ring)';
  const menu = root => path.join(root, 'menu', 'common.tpf.dcx');
  const output = menu(path.join(base, 'mods', generated, 'dvdroot_ps4'));
  const write = (root, a, b) => {
    const header = Buffer.alloc(76);
    header.write('DCX'); header.write('DFLT', 40); header.write('DCA', 68);
    const data = encode(header, new Map([['KG', a], ['ICON', b]].map(([k, v]) =>
      [k, { meta: Buffer.alloc(28), data: Buffer.alloc(4, v) }])));
    fs.mkdirSync(path.dirname(menu(root)), { recursive: true });
    fs.writeFileSync(menu(root), data);
  };
  try {
    write(path.join(game, 'dvdroot_ps4'), 1, 1);
    write(path.join(game + '-mods', 'dvdroot_ps4'), 1, 3);
    write(path.join(base, 'mods', mod), 2, 1);
    sync(game, true);
    assert.deepEqual([...read(fs.readFileSync(output)).rows.values()].map(e => e.data[0]), [3, 2]);
    fs.writeFileSync(path.join(base, 'mods.json'), JSON.stringify({ disabled: [mod] }));
    sync(game, true);
    assert.equal(fs.existsSync(output), false);
    fs.writeFileSync(path.join(base, 'mods.json'), '{}');
    sync(game, true);
    sync(game, false);
    assert.equal(fs.existsSync(output), false);
    sync(game, true);
    fs.writeFileSync(output, 'custom');
    assert.throws(() => sync(game, false));
    assert.equal(fs.readFileSync(output, 'utf8'), 'custom');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
test('BND4 preserves referenced IDs, keeps independent assets and rejects ambiguous additions', () => {
  const { read, merge, encode } = require('./src/binder');
  const header = Buffer.alloc(76), prefix = Buffer.alloc(64);
  header.write('DCX'); header.write('DFLT', 40); header.write('DCA', 68);
  prefix.write('BND4'); prefix.writeUInt32LE(36, 32); prefix.writeUInt32LE(0x7401, 48);
  const make = (...entries) => encode({ header, prefix },
    entries.map(([id, name, value]) => ({ name, id, buf: Buffer.from(value) })));
  const model = [200, 'a.flver', 'model'], texture = [100, 'a.tpf', 'texture'];
  const base = make(texture, model);
  const a = make([100, 'a.tpf', 'new'], model, [300, 'x.hkx', 'extra']);
  const b = make(texture, [200, 'a.flver', 'changed']);
  for (const [left, right] of [[a, b], [b, a]]) {
    const result = merge(base, left, right);
    assert.equal(result.conflicts, 0);
    assert.deepEqual([...read(result.file).entries.values()].map(e => [e.id, e.buf.toString()]),
      [[100, 'new'], [200, 'changed'], [300, 'extra']]);
  }
  assert.equal(merge(base, a, base).file, a);
  assert.equal(merge(base, base, b).file, b);
  const patch = make(texture, [200, 'a.flver', 'patched']);
  assert.equal(merge(base, b, patch).file, patch);
  assert.equal(merge(base, patch, b).conflicts, 1);
  assert.throws(() => merge(base, a, make(texture, model, [300, 'y.hkx', 'other'])), /ambiguous/);
  assert.throws(() => merge(base, a, make(texture, [201, 'a.flver', 'changed'])), /ambiguous/);
  assert.throws(() => merge(base, a, make(texture)), /ambiguous/);
});
test('talk archives route only by map and resolve overlapping ESDs as whole scripts', () => {
  const { read, merge, encode, register } = require('./src/binder');
  const handlers = [];
  register({ registerMerge: fn => handlers.push(fn({ id: 'bloodborne' })) }, s => s);
  const accepts = path => handlers.filter(h => h.filter(path)).length;
  assert.equal(accepts('mod\\script\\talk\\m21_00_00_00.talkesdbnd.dcx'), 1);
  assert.equal(accepts('mod/script/talk/m21_00_00_00.talkesdbnd.dcx.bak'), 0);
  assert.equal(accepts('mod/script/other/m21_00_00_00.talkesdbnd.dcx'), 0);
  const header = Buffer.alloc(76), prefix = Buffer.alloc(64);
  header.write('DCX'); header.write('DFLT', 40); header.write('DCA', 68);
  prefix.write('BND4'); prefix.writeUInt32LE(36, 32); prefix.writeUInt32LE(0x7401, 48);
  const make = values => encode({ header, prefix }, values.map((v, id) =>
    ({ name: 't21000' + id + '.esd', id, buf: Buffer.from([v]) })));
  const base = make([0, 0, 0]), a = make([1, 2, 0]), b = make([0, 3, 4]);
  for (const [first, last, winner] of [[a, b, 3], [b, a, 2]]) {
    const result = merge(base, first, last);
    assert.equal(result.conflicts, 1);
    assert.deepEqual([...read(result.file).entries.values()].map(e => e.buf[0]), [1, winner, 4]);
  }
});
test('EMEVD rebases argument blocks and preserves independent events in both orders', () => {
  const { encode, decode, combine } = require('./src/events');
  const header = Buffer.alloc(144);
  Buffer.from('4556440000ff0000cc000000', 'hex').copy(header);
  const layout = { header, tail: Buffer.from('test'), nl: 0 };
  const event = (id, value) => {
    const instructions = Buffer.alloc(32), replacements = Buffer.alloc(32);
    instructions.writeUInt32LE(4, 8);
    instructions.writeUInt32LE(0xffffffff, 24);
    replacements.writeUInt32LE(4, 24);
    return [BigInt(id), { instructions, args: Buffer.alloc(4, value), replacements, flags: Buffer.alloc(8) }];
  };
  const file = (...rows) => decode(encode(layout, new Map(rows)));
  const base = file(event(0, 0), event(1, 1));
  const a = file(event(0, 2), event(1, 3));
  const b = file(event(0, 4), event(1, 1), event(2, 5));
  for (const [left, right, winner] of [[a, b, 4], [b, a, 2]]) {
    const { events, conflicts } = combine(base, left, right);
    assert.equal(conflicts, 1);
    const output = encode(base, events);
    assert.deepEqual([...decode(output).events.values()].map(e => e.args[0]), [winner, 3, 5]);
    assert.deepEqual(encode(base, decode(output).events), output);
    output.writeUInt32LE(99, 144 + 48 * 3 + 16);
    assert.throws(() => decode(output), /EMEVD/);
  }
  assert.throws(() => combine(base, a, file(event(0, 1))), /EMEVD/);
  assert.throws(() => combine(base, a, { ...b, tail: Buffer.alloc(4) }), /EMEVD/);
});
test('Effects use names across ID collisions and later mods win only competing changes', () => {
  const { combine } = require('./src/effects');
  const entry = (name, id, n) => [name, { name, id, buf: Buffer.from([n]) }];
  const base = new Map([entry('a.fxr', 0, 1), entry('b.fxr', 1, 2)]);
  const left = new Map([...base, entry('a.fxr', 0, 3), entry('b.fxr', 1, 4), entry('c.fxr', 2, 5)]);
  const right = new Map([...base, entry('a.fxr', 0, 6), entry('d.fxr', 2, 7), entry('c.fxr', 9, 5)]);
  for (const [a, b, winner] of [[left, right, 6], [right, left, 3]]) {
    const { result, conflicts } = combine(base, a, b);
    assert.equal(conflicts, 1);
    assert.equal(new Set(result.map(e => e.id)).size, 4);
    assert.deepEqual(Object.fromEntries(result.map(e => [e.name, e.buf[0]])),
      { 'a.fxr': winner, 'b.fxr': 4, 'c.fxr': 5, 'd.fxr': 7 });
  }
  assert.throws(() => combine(base, left, new Map()), /ambiguous/);
});
test('Effects validate BND4 names, group IDs and offsets before combining', () => {
  const { encode, read, merge } = require('./src/effects');
  const header = Buffer.alloc(76), prefix = Buffer.alloc(64);
  header.write('DCX'); header.write('DFLT', 40); header.write('DCA', 68);
  prefix.write('BND4'); prefix.writeUInt32LE(36, 32); prefix.writeUInt32LE(0x7401, 48);
  const entry = (id, name) => ({ id, name, buf: Buffer.from(name) });
  const make = (...entries) => encode({ header, prefix }, entries);
  const a = entry(0, 'a.fxr'), b = entry(1, 'b.fxr'), c = entry(1, 'c.fxr');
  const out = merge(make(a), make(a, b), make(a, c));
  assert.equal(out.count, 3);
  assert.deepEqual([...read(out.file).entries.keys()], ['a.fxr', 'b.fxr', 'c.fxr']);
  assert.throws(() => read(make(b, c)), /ambiguous/);
  assert.throws(() => read(make(a, entry(1, 'A.fxr'))), /ambiguous/);
  assert.throws(() => read(make(entry(0, 'wrong.tpf'))), /ambiguous/);
});
test('FMG round-trip preserves UTF-16, nulls, gaps and shared values', () => {
  const { encode, decode } = require('./src/messages');
  const rows = new Map([[0, null], [1, ''], [501, 'Охотник'], [502, '🌙'], [20000, 'Охотник']]);
  assert.deepEqual(decode(encode(rows)), rows);
  assert.deepEqual(decode(encode(new Map())), new Map());
  const invalid = encode(rows);
  invalid.writeUInt32LE(9999999, 48);
  assert.throws(() => decode(invalid), /FMG/);
  assert.throws(() => decode(encode(rows).subarray(0, -2)), /FMG/);
});
test('translations combine by message ID and preserve PC menu strings', () => {
  const { menuRows, combine } = require('./src/messages');
  const extra = menuRows('# PC\n116020\tSettings\tLine\\nHelp\n14000332\tEvent\n920010\tConfirm');
  assert.equal(extra.get(201).get(116020), 'Line\nHelp');
  assert.equal(extra.get(30).get(14000332), 'Event');
  assert.equal(extra.get(204).get(920010), 'Confirm');
  const base = new Map([[1, 'old'], [2, 'two'], [3, null]]);
  const first = combine(base, base, new Map([[1, 'new'],[2, 'other'],[116020,'Настройки']]),extra.get(200));
  const next = combine(base, first.rows, new Map([[1, 'later'], [2,'two'], [3,''], [116020,'Settings']]), extra.get(200));
  assert.equal(next.conflicts, 1);
  assert.deepEqual([...next.rows], [[1,'later'], [2,'other'], [3,''], [116020,'Настройки']]);
  assert.equal(combine(base,base,base,extra.get(200)).added, 1);
});
test('media, sound metadata and area lists have constrained destinations', async () => {
  const files = ['movie/sprj_advertise.mp4','sprj_main_eng.itl','sprj_multimix.mix',
    'map/entryfilelist/e002102950_00.entryfilelist','eventnameid.txt','icon01.png',
    'default_drawparam.parambnd.dcx','preview.mp4','movie/trailer.mp4','sound/notes.txt','menu/icon01.png'];
  const result = await install(files);
  assert.deepEqual(result.instructions.map((r) => r.destination.split(path.sep).join('/')), [
    'movie/sprj_advertise.mp4','sound/sprj_main_eng.itl','sound/sprj_multimix.mix',
    'map/entryfilelist/e002102950_00.entryfilelist','action/eventnameid.txt','other/icon01.png',
    'param/drawparam/default_drawparam.parambnd.dcx',
  ]);
});
test('partial paths use the game tree and ask once per group of ambiguous language files', async (ctx) => {
  const game = tmp(ctx);
  const names = ['enggb','engus'].flatMap((lang) => ['item','menu'].map((m) => 'msg/'+lang+'/'+m+'.msgbnd.dcx'));
  names.push('event/m29_10_00_00/m29_10_01_00.emevd.dcx','param/drawparam/a.gparam.dcx','menu/title.gfx');
  for (const n of names) {
    const file = path.join(game,'dvdroot_ps4',n);
    fs.mkdirSync(path.dirname(file),{ recursive: true });
    fs.writeFileSync(file, '');
  }
  let asked = 0;
  const choose = async (dirs) => {
    assert.deepEqual(dirs, ['msg/enggb','msg/engus']);
    asked++;
    return 'msg/enggb';
  };
  const files = ['pack/item.msgbnd.dcx','pack/menu.msgbnd.dcx','engus/item.msgbnd.dcx',
    'engus/menu.msgbnd.dcx','m29_10_00_00/m29_10_01_00.emevd.dcx','param/a.gparam.dcx','title.gfx',
    'backup/title.gfx','readme.txt'];
  const result = await install(files, choose, t, undefined, undefined, game);
  assert.equal(asked,1);
  assert.deepEqual(result.instructions.map((r) => r.destination.split(path.sep).join('/')),names);
  await assert.rejects(install(files, undefined, t, undefined, undefined, game), /Choose a game folder/);
  await assert.rejects(install(files, async () => '../other', t, undefined, undefined, game), /No version/);
});
test('BBPort INI preserves user edits through reordering, disable and purge', (ctx) => {
  const { sync } = require('./src/ini');
  const { replace } = require('./src/presets');
  const base = tmp(ctx);
  const file = path.join(base, 'bbport.ini');
  const original = '\ufeff# header\r\nfps = 30 ; custom\r\n[a]\r\nspeed=1\r\n[b]\r\nspeed=2\r\n';
  fs.writeFileSync(file, original);
  const a = 'fps=60\n[a]\nspeed=3\n', b = '[b]\nspeed=4', c = 'fps=90\nnew=1';
  const read = () => fs.readFileSync(file, 'utf8');
  assert.equal(sync(base, [a,b], replace).conflicts.size, 0);
  assert.equal(read(), original.replace('30', '60').replace('=1', '=3').replace('=2', '=4'));
  assert.equal(sync(base, [a,b,c], replace).conflicts.size, 1);
  assert.match(read(), /90 ; custom/);
  sync(base, [c,b,a], replace);
  assert.match(read(), /60 ; custom/);
  fs.writeFileSync(file, read().replace('=3', '=7'));
  sync(base, [b], replace);
  assert.equal(read(), original.replace('=1', '=7').replace('=2', '=4'));
  sync(base, [], replace);
  assert.equal(read(), original.replace('=1', '=7'));
  assert.equal(fs.readFileSync(file + '.vortex.bak', 'utf8'), original);
  assert.equal(fs.existsSync(path.join(base, 'user/Vortex/bbport-keys.json')), false);
});
test('full settings snapshots merge differences and skip path injection', () => {
  const { bake } = require('./src/ini');
  const current = 'a=1\nb=2\npath=stock\n';
  const result = bake(current, new Map(), ['a=4\nb=2\npath=stock', 'a=1\nb=5\npath=stock', 'path=../x']);
  assert.equal(result.text, 'a=4\nb=5\npath=stock\n');
});
test('ReShade merges identical preset names by section including new keys', () => {
  const { shader } = require('./src/ini');
  const a = 'Techniques=A\n[A.fx]\nValue=0.25\n[B.fx]\nValue=8\n';
  const b = 'Techniques=B\n[A.fx]\nValue=0.4\nTint=1,2,3\n[C.fx]\nX=1';
  assert.equal(shader(a,b), 'Techniques=B\n[A.fx]\nValue=0.4\nTint=1,2,3\n[B.fx]\nValue=8\n[C.fx]\nX=1\n');
});
test('BBPort alternatives require a single choice before deployment', async (ctx) => {
  const base = tmp(ctx);
  const files = ['low/bbport.ini','high/bbport.ini'];
  for (const f of files) {
    fs.mkdirSync(path.join(base, path.dirname(f)));
    fs.writeFileSync(path.join(base, f), 'fps=60');
  }
  await assert.rejects(install(files, undefined, t, base), /Select one/);
  const chosen = await install(files, async (choices) => choices[1], t, base);
  assert.equal(chosen.instructions[0].source, files[1]);
  assert.equal(chosen.instructions[0].destination, path.join('tools','Vortex','Presets','bbport.ini'));
});
test('Remaster map resources retain their area paths without XML extraction metadata', async () => {
  const result = await install(['map/m21/m21.arealoadlist', 'm24/gi_envrow_m24_00_0000.dds',
    'dvdroot_ps4/map/m22_00_00_00/yebis2paramfile.filterparam', 'map/m22_00_00_00/a.flver-wdcx.xml',
    'menu/preview.dds', 'map/example/preview.dds']);
  assert.deepEqual(result.instructions.map((i) => i.destination.split(path.sep).join('/')), [
    'map/m21/m21.arealoadlist', 'map/m24/gi_envrow_m24_00_0000.dds', 'map/m22_00_00_00/yebis2paramfile.filterparam',
  ]);
});
test('Rebind installs the editor and profile without replacing the port', async () => {
  const files = ['Open Controller Remapper.bat', 'runtime/BBPort_Controller_Remapper.html',
    'controller-remap.ini', 'Launch BBPort with Controller Remap.bat', 'runtime/bb-probe.exe', 'runtime/SDL3.dll'];
  const result = await install(files.map((file) => 'Mod/' + file));
  assert.deepEqual(result.instructions.filter((i) => i.type === 'copy').map((i) => i.source).sort(),
    files.slice(0, 3).map((file) => 'Mod/' + file).sort());
  const single = await install(['custom/Controller-Remap.ini']);
  assert.equal(single.instructions[0].destination, path.join('BBPort_Rebind', 'controller-remap.ini'));
  await assert.rejects(install(['a/controller-remap.ini', 'b/controller-remap.ini']), /Duplicate/);
});
test('Rebind is scoped to Play and preserves stick axes, extra buttons and the default environment', async (ctx) => {
  const root = tmp(ctx);
  const { prepare } = require('./src/runtime');
  const dir = path.join(root, 'BBPort_Rebind');
  fs.mkdirSync(dir);
  const file = path.join(dir, 'controller-remap.ini');
  const env = { BB_PAD_CENTER: '0' };
  fs.writeFileSync(file, '# Defaults\r\nsouth=cross\ntouchpad=touchpad\nback=touchpad');
  assert.deepEqual(await prepare(root, env, t), env);
  fs.writeFileSync(file, 'south=circle\neast=cross\nleftshoulder=none\nlefttrigger=r2\nrighttrigger=l2');
  const rows = (await prepare(root, env, t)).SDL_GAMECONTROLLERCONFIG.trim().split('\n');
  assert.equal(rows.length, 18);
  for (const row of rows) {
    assert.match(row, /,b:b0,a:b1,/);
    assert.doesNotMatch(row, /,leftshoulder:/);
    assert.match(row, /,leftx:a0,lefty:a1,/);
  }
  assert.match(rows[0], /righttrigger:a2,.*lefttrigger:a5,/);
  assert.match(rows.at(-1), /paddle1:b16,/);
  assert.equal(env.SDL_GAMECONTROLLERCONFIG, undefined);
  fs.writeFileSync(file, 'south=circle,guide:b1');
  await assert.rejects(prepare(root, env, t), /Invalid controller/);
});
function tmp(ctx) {
  const root = fs.mkdtempSync(path.join(require('os').tmpdir(), 'bbport-'));
  ctx.after(() => fs.rmSync(root, { recursive: true, force: true }));
  return root;
}
test('tools stay isolated, native modules need permission', async () => {
  const tool = await install(['x/BloodborneModMerger.exe', 'x/Defs/Weapon.xml']);
  assert.ok(tool.instructions[1].destination.endsWith(path.join('Defs', 'Weapon.xml')));
  const native = ['mods/A/native_mod.json', 'mods/A/init.py', 'scripts/native_mods.py', 'run.py'];
  await assert.rejects(install(native), /native_mods/);
  const approved = await install(native, undefined, t, undefined, async () => true);
  assert.deepEqual(
    approved.instructions.filter((i) => i.source).map((i) => i.source),
    native.slice(0, 2),
  );
  await assert.rejects(install(['../BBTools.exe']), /Unsafe/);
});
test('mixed patches and presets never replace built-in settings', async (ctx) => {
  const dir = tmp(ctx);
  const xml = '<Patch><Metadata Name="X" AppVer="01.09"><Line/></Metadata></Patch>';
  for (const name of ['X.xml', 'Bloodborne.xml']) fs.writeFileSync(path.join(dir, name), xml);
  fs.writeFileSync(path.join(dir, 'color.ini'), 'Techniques=Color@Color.fx');
  await assert.rejects(install(['Bloodborne.xml'], undefined, t, dir), /Unsupported/);
  const result = await install(
    ['X.xml', 'color.ini', 'mods/My HUD/dvdroot_ps4/menu/foo.gfx'],
    undefined,
    t,
    dir,
  );
  assert.deepEqual(
    result.instructions.slice(0, 3).map((i) => i.destination.replaceAll('\\', '/')),
    ['patches/X.xml', 'bin/color.ini', 'mods/My HUD/dvdroot_ps4/menu/foo.gfx'],
  );
  assert.equal(apply('# a\r\nfps=30\r\n', 'fps=60\nnew=1'), '# a\r\nfps=60\r\n');
});
test('standalone Bloodborne.xml gets a stable external name and matching BBPort keys', async (ctx) => {
  const { metadata, destination } = require('./src/patches');
  const dir = tmp(ctx);
  const entry = '<Metadata Name = "Refill / &#65; &amp; B" AppVer="01.09" isEnabled="TRUE">' +
    '<PatchList><Line Address="0x100" Type="bytes" Value="11"/></PatchList></Metadata>';
  const xml = '<Patch><ID>CUSA00207</ID>' + entry + '</Patch>';
  fs.writeFileSync(path.join(dir, 'Bloodborne.xml'), xml);
  const result = await install(['Bloodborne.xml'], undefined, t, dir);
  const name = destination('Bloodborne.xml', xml);
  assert.match(name, /^Vortex-Refill-A-B-[0-9a-f]{12}\.xml$/);
  assert.equal(result.instructions[0].destination, path.join('patches', name));
  assert.equal(destination('BLOODBORNE.XML', xml.replace('11', '22')), name);
  assert.equal(metadata(xml)[0].label, 'Refill / A & B');
  assert.equal(metadata(xml)[0].enabled, true);
  assert.equal(destination('Bloodborne.xml', xml.replace(entry, entry + entry)), undefined);
  assert.equal(destination('bbbridge-live-map.xml', xml), undefined);
  assert.equal(destination('x.xml', xml.replace('CUSA00207', 'CUSA99999')), undefined);
  assert.equal(destination('x.xml', xml.replace('01.09', '01.08')), undefined);
  assert.equal(destination('x.xml', xml.replace('Name', 'AppElf="other" Name')), undefined);
});
test('launcher order retains missing mods, disabled names and other settings', (ctx) => {
  const dir = tmp(ctx);
  for (const name of ['A', 'B'])
    fs.mkdirSync(path.join(dir, 'mods', name, 'dvdroot_ps4'), { recursive: true });
  fs.writeFileSync(
    path.join(dir, 'mods.json'),
    JSON.stringify({ order: ['Offline'], disabled: ['A', 'Offline'], other: 1 }),
  );
  const state = order.load(dir);
  const items = state.items.reverse();
  order.save(order.load(dir), items, t);
  assert.deepEqual(order.load(dir).data, {
    order: ['B', 'A', 'Offline'],
    disabled: ['Offline', 'A'],
    other: 1,
  });
  assert.throws(() => order.save(state, items.slice(1), t), /Refresh/);
});
test('full save backup and stale restore rejection on disposable copies', async (ctx) => {
  const dir = tmp(ctx),
    live = path.join(dir, 'SPRJ0005'),
    src = path.join(dir, 'pack'),
    backup = path.join(dir, 'backups');
  const a = require('./dist/save-game-config')(() => dir, t).adapter;
  for (const folder of [live, src]) {
    fs.mkdirSync(folder);
    fs.writeFileSync(path.join(folder, 'userdata0000'), Buffer.alloc(1310720, folder === live ? 1 : 2));
    fs.writeFileSync(path.join(folder, 'userdata0010'), Buffer.alloc(262144));
  }
  const plan = await a.planLiveRestore(await a.listSaves(src), live);
  await a.restoreLiveSaves(plan, live, backup);
  assert.equal(fs.readFileSync(path.join(live, 'userdata0000'))[0], 2);
  await assert.rejects(a.restoreLiveSaves(plan, live, backup), /changed/);
  const saved = (await a.listProfileSaves(backup)).find(
    (s) => fs.readFileSync(path.join(s.root, 'userdata0000'))[0] === 1,
  );
  await a.restoreLiveSaves(await a.planLiveRestore([saved], live), live, backup);
  assert.equal(fs.readFileSync(path.join(live, 'userdata0000'))[0], 1);
});
test('CSV merges named fields, keeps packed neighbours and rejects unsafe row edits', () => {
  const { apply } = require('./src/param-csv');
  const base = Buffer.alloc(120);
  base.writeUInt32LE(120);
  base.writeUInt16LE(1, 10);
  base.write('EQUIP_MTRL_SET_PARAM_ST', 12);
  base[45] = 4;
  base[46] = 7;
  base.writeUInt32LE(88, 48);
  base.writeInt32LE(600, 64);
  base.writeUInt32LE(88, 72);
  base[113] = 0x82;
  const patch = text => apply(Buffer.from(base), text);
  const left = patch('ID,Name,itemNum01,isDisableDispNum01,\n600,"One, two",-1,1');
  const right = patch('ID,itemNum01,materialId01\n600,3,3010');
  const stats = { applied: 0, conflicts: 0 };
  const merged = params.mergeTable(base, left, right, stats);
  assert.deepEqual([merged[113], merged[108], merged.readInt32LE(88), stats.conflicts], [0x83, 3, 3010, 1]);
  assert.equal(params.mergeTable(base, right, left, stats)[108], 255);
  for (const bad of ['ID,wrong\n600,3', 'ID,itemNum01\n600,128', 'ID,itemNum01\n999,1',
    'ID,itemNum01\n600,1\n600,2', 'ID,itemNum01\n600,1junk', 'ID,itemNum01\n600,"1']) {
    assert.throws(() => patch(bad));
  }
});
test('PARAM keeps duplicate IDs distinct, rejects truncated rows', () => {
  const buf = Buffer.alloc(120);
  buf.writeUInt32LE(120);
  buf.writeUInt16LE(2, 10);
  buf[45] = 4;
  buf[46] = 7;
  buf.writeUInt32LE(112, 48);
  buf.writeUInt32LE(112, 72);
  buf.writeUInt32LE(116, 96);
  assert.deepEqual([...params.rows(buf).map.keys()], ['0/0', '0/1']);
  assert.throws(() => params.rows(buf.subarray(0, 119)));
  const left = Buffer.from(buf),
    right = Buffer.from(buf);
  left[112] = 4;
  right[116] = 8;
  const stats = { applied: 0, conflicts: 0 };
  const both = params.mergeTable(buf, left, right, stats);
  assert.deepEqual([both[112], both[116], stats.conflicts], [4, 8, 0]);
  right[112] = 9;
  const won = params.mergeTable(buf, left, right, stats);
  assert.deepEqual([won[112], won[116], stats.conflicts], [9, 8, 1]);
});
test('packed flags and multi-byte fields have independent winners', () => {
  const { combine } = require('./src/fields');
  const layout = [
    [[0, 1]],
    [[0, 2]],
    [
      [1, 255],
      [2, 255],
    ],
    [[3, 255]],
  ];
  const base = Buffer.alloc(4),
    a = Buffer.from([1, 4, 0, 9]),
    b = Buffer.from([2, 0, 1, 0]);
  for (const [earlier, later, expected] of [
    [a, b, [3, 0, 1, 9]],
    [b, a, [3, 4, 0, 9]],
  ]) {
    const stats = { conflicts: 0 };
    assert.deepEqual([...combine(layout, base, earlier, later, stats)], expected);
    assert.equal(stats.conflicts, 1);
  }
});
test('character reader validates name and stat total', () => {
  const { character } = require('./src/characters');
  const data = Buffer.alloc(1310720),
    pos = 33731;
  assert.equal(character(data), undefined);
  data.write('FACE', pos + 34028 + 469);
  data.write('Hunter', pos + 1, 'utf16le');
  data.writeUInt32LE(10, pos - 23);
  for (const key of [103, 95, 79, 71, 63, 55]) data.writeUInt32LE(10, pos - key);
  assert.equal(character(data).name, 'Hunter');
  data.writeUInt32LE(999, pos - 23);
  assert.equal(character(data), undefined);
});
test('randomizer ZIP retains its native folder', async () => {
  const root = 'Bloodborne-Standalone-Random-1234';
  const r = await install([root + '/dvdroot_ps4/map/MapStudio/m22_00_00_00.msb.dcx']);
  assert.ok(r.instructions[0].destination.startsWith(path.join('mods', root, 'dvdroot_ps4')));
});
test('runtime packages reject unverified DLLs', async (ctx) => {
  const dir = tmp(ctx);
  fs.writeFileSync(path.join(dir, 'ReShade64.dll'), 'invalid');
  await assert.rejects(install(['ReShade64.dll'], undefined, t, dir), /Vulkan/);
  const input = { EXAMPLE: '1' };
  assert.deepEqual(await require('./src/runtime').prepare(dir, input, t), input);
});
