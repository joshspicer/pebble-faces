// Files out of a .zip, by the format's own description (pkware.com/appnote; RFC 1951 for what's deflated).
var LENGTHS = [3, 4, 5, 6, 7, 8, 9, 10, 11, 13, 15, 17, 19, 23, 27, 31, 35, 43, 51, 59, 67, 83, 99, 115, 131, 163, 195, 227, 258];
var DISTANCES = [1, 2, 3, 4, 5, 7, 9, 13, 17, 25, 33, 49, 65, 97, 129, 193, 257, 385, 513, 769, 1025, 1537, 2049, 3073, 4097, 6145, 8193, 12289, 16385, 24577];
var ORDER = [16, 17, 18, 0, 8, 7, 9, 6, 10, 5, 11, 4, 12, 3, 13, 2, 14, 1, 15];

// A table from the next bits, as many as the longest code has, to a symbol and its length.
function codes(lengths) {
  var bits = Math.max.apply(null, [].slice.call(lengths)), size = 1 << bits, table = new Uint16Array(size), long = new Uint8Array(size), code = 0;
  for (var n = 1; n <= bits; n++, code <<= 1) {
    for (var i = 0; i < lengths.length; i++) {
      if (lengths[i] !== n) continue;
      for (var back = 0, k = 0; k < n; k++) back |= (code >> k & 1) << n - 1 - k; // they come lowest bit first
      for (; back < size; back += 1 << n) { table[back] = i; long[back] = n; }
      code++;
    }
  }
  return { bits: bits, table: table, long: long };
}
function many(n, length) { var a = []; while (n--) a.push(length); return a; }
var fixed;

function inflate(from, size) {
  var out = new Uint8Array(size), at = 0, end = 0, held = 0, have = 0, last;
  function need(n) { while (have < n) { held |= (from[at++] || 0) << have; have += 8; } }
  function take(n) {
    if (!n) return 0;
    need(n);
    var v = held & (1 << n) - 1;
    held >>>= n;
    have -= n;
    return v;
  }
  function symbol(c) {
    need(c.bits);
    var i = held & (1 << c.bits) - 1, n = c.long[i];
    if (!n || at > from.length + 4) throw new Error('This file is damaged');
    held >>>= n;
    have -= n;
    return c.table[i];
  }
  function tables() {
    var literals = take(5) + 257, distances = take(5) + 1, n = take(4) + 4, lengths = many(19, 0), all = [];
    for (var i = 0; i < n; i++) lengths[ORDER[i]] = take(3);
    var c = codes(lengths);
    while (all.length < literals + distances) {
      var s = symbol(c);
      all = all.concat(s < 16 ? s : s === 16 ? many(3 + take(2), all[all.length - 1]) : many(s === 17 ? 3 + take(3) : 11 + take(7), 0));
    }
    return [codes(all.slice(0, literals)), codes(all.slice(literals))];
  }
  do {
    last = take(1);
    var kind = take(2);
    if (!kind) { // stored as it is
      at -= have >> 3;
      held = have = 0;
      var n = from[at] | from[at + 1] << 8;
      out.set(from.subarray(at + 4, at + 4 + n), end);
      at += 4 + n;
      end += n;
      continue;
    }
    fixed = fixed || [codes(many(144, 8).concat(many(112, 9), many(24, 7), many(8, 8))), codes(many(30, 5))];
    var both = kind === 1 ? fixed : tables(), s;
    while ((s = symbol(both[0])) !== 256) {
      if (s < 256) { out[end++] = s; continue; }
      s -= 257;
      var length = LENGTHS[s] + take(s < 8 || s === 28 ? 0 : (s >> 2) - 1), d = symbol(both[1]), back = end - DISTANCES[d] - take(d < 4 ? 0 : (d >> 1) - 1);
      if (back < 0 || end + length > size) throw new Error('This file is damaged');
      while (length--) out[end++] = out[back++];
    }
  } while (!last);
  return out;
}

// { name: a function that gives its bytes }, or null if it isn't a .zip.
function open(b) {
  var end = b.length - 22, files = {};
  function two(i) { return b[i] | b[i + 1] << 8; }
  function four(i) { return two(i) + two(i + 2) * 65536; }
  while (end >= 0 && four(end) !== 0x06054b50) end--;
  if (end < 0) return null;
  for (var i = four(end + 16), left = two(end + 10); left--; i += 46 + two(i + 28) + two(i + 30) + two(i + 32)) {
    if (four(i) !== 0x02014b50) return null;
    var name = String.fromCharCode.apply(null, b.subarray(i + 46, i + 46 + two(i + 28)));
    files[name] = read.bind(null, two(i + 10), four(i + 20), four(i + 24), four(i + 42));
  }
  function read(method, packed, size, at) {
    var from = at + 30 + two(at + 26) + two(at + 28), bytes = b.subarray(from, from + packed);
    return method ? inflate(bytes, size) : bytes;
  }
  return files;
}

module.exports = { open: open };
