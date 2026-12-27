// Reads the tables of an SQLite database that's in memory (sqlite.org/fileformat.html). Only reads: Anki's collections are these.
var bytes = require('./bytes');

// A table's columns, from how it was created.
function columns(sql) {
  sql = sql.replace(/--.*|\/\*[\s\S]*?\*\//g, '');
  var inside = sql.substring(sql.indexOf('(') + 1, sql.lastIndexOf(')')), depth = 0, parts = [''], out = { names: [], key: -1 };
  for (var i = 0; i < inside.length; i++) {
    if (inside[i] === '(') depth++;
    if (inside[i] === ')') depth--;
    if (inside[i] === ',' && !depth) parts.push(''); else parts[parts.length - 1] += inside[i];
  }
  parts.forEach(function (p) {
    var name = /^\s*["`[]?(\w+)/.exec(p)[1];
    if (/^\s*(primary\s+key|unique|check|foreign|constraint)\b/i.test(p)) return;
    if (/^\s*\S+\s+integer\b.*\bprimary\s+key\b/i.test(p)) out.key = out.names.length; // it's the row's own number
    out.names.push(name);
  });
  return out;
}

function open(b) {
  var size = b[16] << 8 | b[17], most, tables = {};
  if (size === 1) size = 65536;
  most = size - b[20]; // of a page's bytes are for its content
  function two(i) { return b[i] << 8 | b[i + 1]; }
  function four(i) { return two(i) * 65536 + two(i + 2); }

  // A number of one to nine bytes: { v, at } after it.
  var at;
  function number() {
    var v = 0;
    for (var i = 0; i < 8; i++) {
      var x = b[at++];
      v = v * 128 + (x & 127);
      if (x < 128) return v;
    }
    return v * 256 + b[at++];
  }

  // A row's bytes: what doesn't fit its page is in a chain of others.
  function content(length, table) {
    var fits = table ? most - 35 : ((most - 12) * 64 / 255 | 0) - 23, least = ((most - 12) * 32 / 255 | 0) - 23, here = length;
    if (length <= fits) return { b: b, at: at };
    here = least + (length - least) % (most - 4);
    if (here > fits) here = least;
    var out = new Uint8Array(length), page = four(at + here), done = here;
    out.set(b.subarray(at, at + here));
    while (done < length) {
      if (!page) throw new Error('This file is damaged');
      var from = (page - 1) * size, n = Math.min(length - done, most - 4);
      out.set(b.subarray(from + 4, from + 4 + n), done);
      done += n;
      page = four(from);
    }
    return { b: out, at: 0 };
  }

  // Its values. A text or a blob is a function that gives it, as most aren't needed.
  function values(row) {
    var was = b, now = row.at, end, kinds = [], out = [];
    b = row.b;
    at = now;
    end = now + number();
    while (at < end) kinds.push(number());
    for (var i = 0; i < kinds.length; i++) {
      var k = kinds[i], n = k < 5 ? k : k === 5 ? 6 : k < 8 ? 8 : k < 12 ? 0 : (k - (k & 1 ? 13 : 12)) / 2, v = null;
      if (k === 8 || k === 9) v = k - 8;
      else if (k === 7) v = new DataView(b.buffer, b.byteOffset + end, 8).getFloat64(0);
      else if (k > 11) v = (k & 1 ? bytes.text : bytes.part).bind(null, b, end, end + n);
      else if (k) for (var j = 1, v = b[end] << 24 >> 24; j < n; j++) v = v * 256 + b[end + j];
      out.push(v);
      end += n;
    }
    b = was;
    return out;
  }

  // Calls each(values, row's number) for every row under a page.
  function walk(page, each) {
    var from = (page - 1) * size, head = from + (page === 1 ? 100 : 0), kind = b[head], n = two(head + 3), leaf = kind > 8, table = kind === 5 || kind === 13;
    if ([2, 5, 10, 13].indexOf(kind) < 0) throw new Error('This file is damaged');
    for (var i = 0; i < n; i++) {
      var cell = from + two(head + (leaf ? 8 : 12) + 2 * i), row = 0;
      if (!leaf) walk(four(cell), each);
      if (!leaf && table) continue;
      at = cell + (leaf ? 0 : 4);
      var length = number();
      if (table) row = number();
      each(values(content(length, table)), row);
    }
    if (!leaf) walk(four(head + 8), each);
  }

  walk(1, function (v) { if (v[0]() === 'table') tables[v[1]()] = { root: v[3], sql: v[4]() }; });

  // Calls each(row) for every row of a table, a row being { column: value }; nothing if there's no such table.
  function rows(name, each) {
    var t = tables[name];
    if (!t) return;
    t.columns = t.columns || columns(t.sql);
    walk(t.root, function (v, number) {
      var row = {};
      t.columns.names.forEach(function (c, i) { row[c] = i === t.columns.key ? number : v[i]; });
      each(row);
    });
  }
  return { rows: rows, has: function (name) { return name in tables; } };
}

module.exports = { open: open };
