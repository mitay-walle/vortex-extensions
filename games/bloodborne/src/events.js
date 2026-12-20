'use strict';
const zlib = require('zlib');
const limit = 32 * 1024 * 1024;
const absent = 0xffffffff;
function check(ok) {
  if (!ok) throw Error('Unsupported Bloodborne EMEVD64 layout');
}
const get = (b, at) => Number(b.readBigUInt64LE(at));
const put = (b, at, n) => b.writeBigUInt64LE(BigInt(n), at);

// Normalize instruction argument addresses to each event's own argument block.
// Parameter indices already refer to instructions within that event.
function decode(data) {
  check(data.subarray(0, 12).equals(Buffer.from('4556440000ff0000cc000000', 'hex')) &&
    data.readUInt32LE(12) === data.length);
  const fields = Array.from({ length: 16 }, (_, i) => get(data, 16 + 8 * i));
  const [n, ev, count, ins, a, ax, b, bx, np, param, nl, links, bytes, args, ns, strings] = fields;
  check(ev === 144 && n <= 100000 && ins === ev + 48 * n && args === ins + 32 * count &&
    !a && !b && ax === args && bx === args && param === args + bytes && links === param + np * 32 &&
    strings === links + nl * 8 && strings + ns === data.length);
  const events = new Map();
  let ii = 0, pi = 0, ai = 0;
  for (let at = ev; at < ins; at += 48) {
    const id = data.readBigInt64LE(at), size = get(data, at + 8), params = get(data, at + 24);
    const empty = size === 0 && data.readBigInt64LE(at + 16) === -1n;
    check(!events.has(id) && (empty || get(data, at + 16) === ii) && ii + size * 32 <= args - ins &&
      get(data, at + 32) === (params ? pi : absent) && pi + params * 32 <= links - param);
    const instructions = Buffer.from(data.subarray(ins + ii, ins + ii + size * 32));
    const begin = ai;
    for (let i = 0; i < instructions.length; i += 32) {
      const len = get(instructions, i + 8);
      check(get(instructions, i + 24) === absent && len % 4 === 0 && ai + len <= bytes &&
        get(instructions, i + 16) === (len ? ai : absent));
      if (len) put(instructions, i + 16, ai - begin);
      ai += len;
    }
    const replacements = data.subarray(param + pi, param + pi + params * 32);
    for (let i = 0; i < replacements.length; i += 32) {
      const index = get(replacements, i), len = replacements.readInt32LE(i + 24);
      check(index < size && len > 0 && get(replacements, i + 8) + len <= get(instructions, index * 32 + 8));
    }
    events.set(id, { empty, instructions, args: data.subarray(args + begin, args + ai),
      replacements, flags: data.subarray(at + 40, at + 48) });
    ii += size * 32;
    pi += params * 32;
  }
  check(ins + ii === args && param + pi === links && bytes - ai < 16 &&
    data.subarray(args + ai, param).every(x => x === 0));
  return { events, header: data.subarray(0, 144), tail: data.subarray(links), nl };
}

function encode({ header, tail, nl }, events) {
  let ni = 0, na = 0, np = 0;
  for (const e of events.values()) {
    ni += e.instructions.length;
    na += e.args.length;
    np += e.replacements.length;
  }
  na = Math.ceil(na / 16) * 16;
  const ins = 144 + 48 * events.size, args = ins + ni, param = args + na, links = param + np;
  check(links + tail.length <= limit);
  const out = Buffer.alloc(links + tail.length);
  header.copy(out);
  out.writeUInt32LE(out.length, 12);
  [events.size, 144, ni / 32, ins, 0, args, 0, args, np / 32, param, nl, links, na, args,
    tail.length - nl * 8, links + nl * 8].forEach((value, i) => put(out, 16 + i * 8, value));
  let at = 144, ii = 0, pi = 0, ai = 0;
  for (const [id, e] of events) {
    out.writeBigInt64LE(id, at);
    put(out, at + 8, e.instructions.length / 32);
    if (e.empty) out.writeBigInt64LE(-1n, at + 16);
    else put(out, at + 16, ii);
    put(out, at + 24, e.replacements.length / 32);
    put(out, at + 32, e.replacements.length ? pi : absent);
    e.flags.copy(out, at + 40);
    e.instructions.copy(out, ins + ii);
    for (let i = 0; i < e.instructions.length; i += 32) {
      if (get(e.instructions, i + 8)) put(out, ins + ii + i + 16, ai + get(e.instructions, i + 16));
    }
    ai += e.args.copy(out, args + ai);
    pi += e.replacements.copy(out, param + pi);
    ii += e.instructions.length;
    at += 48;
  }
  tail.copy(out, links);
  return out;
}

function read(file) {
  const pos = file.indexOf('DCA\0', 44) + 8;
  check(file.toString('latin1', 0, 4) === 'DCX\0' && file.toString('latin1', 40, 44) === 'DFLT' &&
    pos >= 68 && pos <= 256);
  const data = zlib.inflateSync(file.subarray(pos), { maxOutputLength: limit });
  check(data.length === file.readUInt32BE(28));
  return { ...decode(data), dcx: file.subarray(0, pos) };
}
function equal(a, b) {
  return a === b || !!(a && b && a.flags.equals(b.flags) && a.instructions.equals(b.instructions) &&
    a.args.equals(b.args) && a.replacements.equals(b.replacements));
}
function combine(base, previous, incoming) {
  for (const mod of [previous, incoming]) {
    check(base.tail.equals(mod.tail) && base.nl === mod.nl);
    for (const id of base.events.keys()) check(mod.events.has(id));
  }
  const events = new Map(previous.events);
  let conflicts = 0;
  for (const [id, next] of incoming.events) {
    const old = events.get(id), original = base.events.get(id);
    if (equal(original, next) || equal(old, next)) continue;
    if (!equal(original, old)) conflicts++;
    events.set(id, next);
  }
  return { events, conflicts };
}
function merge(original, previous, incoming) {
  const base = read(original);
  const { events, conflicts } = combine(base, read(previous), read(incoming));
  const data = encode(base, events);
  const compressed = zlib.deflateSync(data);
  const header = Buffer.from(base.dcx);
  header.writeUInt32BE(data.length, 28);
  header.writeUInt32BE(compressed.length, 32);
  return { file: Buffer.concat([header, compressed]), count: events.size, conflicts };
}
function register(context, t) {
  const pattern = /[\\/]event[\\/]([a-z0-9_]+\.emevd\.dcx)$/i;
  require('./overlay')(context, t, 'event', pattern, merge);
}
module.exports = { read, decode, encode, combine, merge, register };
