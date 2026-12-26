// Reads an 8-bit RGB PNG that isn't interlaced (https://www.w3.org/TR/png-3), which PebbleKit JS has nothing for: its
// data unpacked (deflate, RFC 1951) and each row's filter undone.
var SIGNATURE = 8, ZLIB_HEAD = 2, CHANNELS = 3;
var LENGTHS = [3, 4, 5, 6, 7, 8, 9, 10, 11, 13, 15, 17, 19, 23, 27, 31, 35, 43, 51, 59, 67, 83, 99, 115, 131, 163, 195, 227, 258]; // RFC 1951 3.2.5
var LENGTH_BITS = [0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 2, 2, 2, 2, 3, 3, 3, 3, 4, 4, 4, 4, 5, 5, 5, 5, 0];
var ORDER = [16, 17, 18, 0, 8, 7, 9, 6, 10, 5, 11, 4, 12, 3, 13, 2, 14, 1, 15];                                          // 3.2.7

// A Huffman code from its symbols' lengths: how many codes there are of each length, and the symbols in order.
function code(lengths) {
  var counts = new Uint16Array(16), at = new Uint16Array(16), symbols = [];
  lengths.forEach(function (n) { counts[n]++; });
  counts[0] = 0;
  for (var i = 1; i < 16; i++) at[i] = at[i - 1] + counts[i - 1];
  lengths.forEach(function (n, symbol) { if (n) symbols[at[n]++] = symbol; });
  return { counts: counts, symbols: symbols };
}

function inflate(input, size) {
  var out = new Uint8Array(size), n = 0, at = 0, held = 0, had = 0, last;
  function bits(want) {
    while (had < want) { held |= input[at++] << had; had += 8; }
    var v = held & (1 << want) - 1;
    held >>>= want;
    had -= want;
    return v;
  }
  function symbol(c) {
    for (var length = 1, value = 0, first = 0, before = 0; length < 16; length++) {
      value |= bits(1);
      var count = c.counts[length];
      if (value - first < count) return c.symbols[before + value - first];
      before += count;
      first = first + count << 1;
      value <<= 1;
    }
    throw new Error('not deflate');
  }
  function repeat(value, times) { var a = []; while (times--) a.push(value); return a; }
  function codes() {
    var literals = bits(5) + 257, distances = bits(5) + 1, some = bits(4) + 4, lengths = repeat(0, 19), all = [];
    for (var i = 0; i < some; i++) lengths[ORDER[i]] = bits(3);
    var c = code(lengths);
    while (all.length < literals + distances) {
      var s = symbol(c);
      all = all.concat(s < 16 ? [s] : s === 16 ? repeat(all[all.length - 1], 3 + bits(2)) : repeat(0, s === 17 ? 3 + bits(3) : 11 + bits(7)));
    }
    return [code(all.slice(0, literals)), code(all.slice(literals))];
  }
  do {
    last = bits(1);
    var type = bits(2);
    if (type === 0) {
      held = had = 0;
      var length = input[at] | input[at + 1] << 8;
      out.set(input.subarray(at + 4, at + 4 + length), n);
      at += 4 + length;
      n += length;
      continue;
    }
    var both = type === 2 ? codes() : [code(repeat(8, 144).concat(repeat(9, 112), repeat(7, 24), repeat(8, 8))), code(repeat(5, 30))];
    for (var s = symbol(both[0]); s !== 256; s = symbol(both[0])) {
      if (s < 256) { out[n++] = s; continue; }
      var run = LENGTHS[s - 257] + bits(LENGTH_BITS[s - 257]), d = symbol(both[1]);
      var extra = d < 4 ? 0 : (d >> 1) - 1, back = d < 4 ? d + 1 : (2 + (d & 1) << extra) + 1 + bits(extra);
      for (; run > 0; run--, n++) out[n] = out[n - back];
    }
  } while (!last);
  return out;
}

function guess(a, b, c) { // the Paeth filter's
  var p = a + b - c, pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c);
  return pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
}

// { width, height, rgb }, or null if it isn't one this reads.
function read(bytes) {
  var parts = [], total = 0, width = 0, height = 0, ok = false;
  function long(i) { return (bytes[i] << 24 | bytes[i + 1] << 16 | bytes[i + 2] << 8 | bytes[i + 3]) >>> 0; }
  for (var at = SIGNATURE; at + 12 <= bytes.length; at += 12 + long(at)) {
    var kind = String.fromCharCode(bytes[at + 4], bytes[at + 5], bytes[at + 6], bytes[at + 7]), from = at + 8, size = long(at);
    if (kind === 'IHDR') {
      width = long(from);
      height = long(from + 4);
      ok = bytes[from + 8] === 8 && bytes[from + 9] === 2 && bytes[from + 12] === 0;
    }
    if (kind === 'IDAT') { parts.push(bytes.subarray(from, from + size)); total += size; }
  }
  if (!ok) return null;
  var packed = new Uint8Array(total), stride = width * CHANNELS, rgb = new Uint8Array(stride * height), n = 0;
  parts.forEach(function (p) { packed.set(p, n); n += p.length; });
  var raw = inflate(packed.subarray(ZLIB_HEAD), (stride + 1) * height);
  for (var y = 0; y < height; y++) {
    var filter = raw[y * (stride + 1)];
    for (var x = 0; x < stride; x++) {
      var i = y * stride + x, a = x < CHANNELS ? 0 : rgb[i - CHANNELS], b = y ? rgb[i - stride] : 0, c = x < CHANNELS || !y ? 0 : rgb[i - stride - CHANNELS];
      rgb[i] = raw[y * (stride + 1) + 1 + x] + (filter === 1 ? a : filter === 2 ? b : filter === 3 ? a + b >> 1 : filter === 4 ? guess(a, b, c) : 0);
    }
  }
  return { width: width, height: height, rgb: rgb };
}

module.exports = { read: read };
