// Text, and the fields of a protocol buffer (protobuf.dev/programming-guides/encoding), out of bytes.
function part(b, from, to) { return b.subarray(from, to); }

// UTF-8. The phone's JavaScript has no TextDecoder.
function text(b, from, to) {
  var out = '', codes = [];
  for (var i = from; i < to;) {
    var c = b[i++];
    if (c > 239) c = (c & 7) << 18 | (b[i++] & 63) << 12 | (b[i++] & 63) << 6 | b[i++] & 63;
    else if (c > 223) c = (c & 15) << 12 | (b[i++] & 63) << 6 | b[i++] & 63;
    else if (c > 191) c = (c & 31) << 6 | b[i++] & 63;
    if (c > 65535) codes.push(0xd800 + (c - 65536 >> 10), 0xdc00 + (c - 65536 & 1023)); else codes.push(c);
    if (codes.length > 4000) { out += String.fromCharCode.apply(null, codes); codes = []; }
  }
  return out + String.fromCharCode.apply(null, codes);
}

// A message's fields by their number: each has all it was given, numbers as they are and the rest as bytes.
function fields(b) {
  var out = {}, at = 0;
  function number() {
    var v = 0, by = 1, x;
    do { x = b[at++]; v += (x & 127) * by; by *= 128; } while (x > 127);
    return v;
  }
  while (at < b.length) {
    var tag = number(), n = Math.floor(tag / 8), kind = tag & 7, size = kind === 1 ? 8 : kind === 5 ? 4 : kind === 2 ? number() : 0;
    if (kind > 2 && kind !== 5) throw new Error('This file is damaged');
    (out[n] = out[n] || []).push(kind ? b.subarray(at, at += size) : number());
  }
  return {
    number: function (n, none) { return n in out ? out[n][0] : none || 0; },
    has: function (n) { return n in out; },
    text: function (n) { return n in out ? text(out[n][0], 0, out[n][0].length) : ''; },
    message: function (n) { return n in out ? fields(out[n][0]) : null; },
    // Four-byte decimals, one or a list.
    floats: function (n) {
      var all = [];
      (out[n] || []).forEach(function (f) { for (var i = 0; i + 4 <= f.length; i += 4) all.push(new DataView(f.buffer, f.byteOffset + i, 4).getFloat32(0, true)); });
      return all.map(function (x) { return Number(x.toPrecision(7)); });
    }
  };
}

module.exports = { text: text, part: part, fields: fields };
