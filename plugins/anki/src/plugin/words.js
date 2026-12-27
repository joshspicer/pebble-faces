// A card's HTML as a watch can show it: plain text, a line for each of its lines.
var MOST = 160; // letters of a side

// HTML's names for signs (html.spec.whatwg.org/multipage/named-characters.html, those of HTML 4): Latin-1 from 160 on in order, the Greek
// alphabet from 913 on, and the rest.
var NAMED = { quot: '"', amp: '&', lt: '<', gt: '>', apos: '\'', OElig: 'Œ', oelig: 'œ', Scaron: 'Š', scaron: 'š', Yuml: 'Ÿ', fnof: 'ƒ', circ: 'ˆ', tilde: '˜', ensp: ' ', emsp: ' ', thinsp: ' ',
  zwnj: '', zwj: '', lrm: '', rlm: '', ndash: '–', mdash: '—', lsquo: '‘', rsquo: '’', sbquo: '‚', ldquo: '“', rdquo: '”', bdquo: '„', dagger: '†', Dagger: '‡', bull: '•', hellip: '…', permil: '‰',
  prime: '′', Prime: '″', lsaquo: '‹', rsaquo: '›', euro: '€', trade: '™', larr: '←', uarr: '↑', rarr: '→', darr: '↓', harr: '↔', rArr: '⇒', hArr: '⇔', part: '∂', prod: '∏', sum: '∑',
  minus: '−', radic: '√', infin: '∞', int: '∫', asymp: '≈', ne: '≠', le: '≤', ge: '≥', loz: '◊', spades: '♠', clubs: '♣', hearts: '♥', diams: '♦' };
('nbsp iexcl cent pound curren yen brvbar sect uml copy ordf laquo not shy reg macr deg plusmn sup2 sup3 acute micro para middot cedil sup1 ordm raquo frac14 frac12 frac34 iquest ' +
  'Agrave Aacute Acirc Atilde Auml Aring AElig Ccedil Egrave Eacute Ecirc Euml Igrave Iacute Icirc Iuml ETH Ntilde Ograve Oacute Ocirc Otilde Ouml times Oslash Ugrave Uacute Ucirc Uuml Yacute ' +
  'THORN szlig agrave aacute acirc atilde auml aring aelig ccedil egrave eacute ecirc euml igrave iacute icirc iuml eth ntilde ograve oacute ocirc otilde ouml divide oslash ugrave uacute ucirc ' +
  'uuml yacute thorn yuml').split(' ').forEach(function (n, i) { NAMED[n] = String.fromCharCode(160 + i); });
'Alpha Beta Gamma Delta Epsilon Zeta Eta Theta Iota Kappa Lambda Mu Nu Xi Omicron Pi Rho - Sigma Tau Upsilon Phi Chi Psi Omega'.split(' ').forEach(function (n, i) {
  NAMED[n] = String.fromCharCode(913 + i);
  NAMED[n.toLowerCase()] = String.fromCharCode(945 + i);
});
NAMED.sigmaf = 'ς';

// What an &…; stands for; one that's no letter, as a number too large, is nothing, and a name that isn't one stays.
function sign(all, name) {
  if (name[0] !== '#') return NAMED.hasOwnProperty(name) ? NAMED[name] : NAMED.hasOwnProperty(name.toLowerCase()) ? NAMED[name.toLowerCase()] : all;
  var n = /^#x/i.test(name) ? parseInt(name.slice(2), 16) : Number(name.slice(1));
  return n > 0 && n <= 0x10ffff && (n < 0xd800 || n > 0xdfff) ? String.fromCodePoint(n) : '';
}

var PICTURE = '(picture)';

// What the watch's fonts would show as a box, or too dark to see, as what they have. An emoji goes: most aren't there. Other alphabets stay, as a watch can
// have them with its language; but a Greek letter by itself is a sign, and has its name.
var SIGNS = { '×': 'x', '✕': 'x', '✖': 'x', '←': '<-', '↔': '<->', '→': '->', '⇒': '->', '⇔': '<->', '⟶': '->', '↑': 'up', '↓': 'down', '′': '\'', '″': '"', '\u2011': '-', '\u2010': '-', '−': '-',
  '✓': 'yes', '✔': 'yes', '✅': 'yes', '✗': 'no', '✘': 'no', '❌': 'no', '☆': '★', '■': '•', '□': '•', '●': '•', '○': '•', '▪': '•', '◦': '•', '▲': '•', '►': '>', '▶': '>', '♠': ' spade', '♥': ' heart', '♦': ' diamond', '♣': ' club', '₹': 'Rs ' };
var GREEK = { α: 'alpha', β: 'beta', γ: 'gamma', δ: 'delta', ε: 'epsilon', ζ: 'zeta', η: 'eta', θ: 'theta', κ: 'kappa', λ: 'lambda', μ: 'µ', ν: 'nu', ξ: 'xi', ρ: 'rho', σ: 'sigma',
  τ: 'tau', φ: 'phi', χ: 'chi', ψ: 'psi', ω: 'omega', Γ: 'Gamma', Δ: '∆', Θ: 'Theta', Λ: 'Lambda', Σ: '∑', Φ: 'Phi', Ψ: 'Psi', Ω: 'Omega' };
var UNSEEN = /[\u00ad\u200b-\u200f\u202a-\u202e\u2060\ufe0e\ufe0f\ufeff]/g, EMOJI = /[\ud83c-\ud83e][\udc00-\udfff]|[\u2600-\u2604\u2607-\u265f\u2667-\u27bf]/g;

function shown(s) {
  return s.normalize('NFC').replace(UNSEEN, '').replace(/[₀-₉]/g, function (c) { return c.charCodeAt(0) - 0x2080; })
    .replace(/[\u0370-\u03ff\u1f00-\u1fff]+/g, function (w) { return GREEK[w] || w; })
    .replace(/[^\0-ÿ]/g, function (c) { return SIGNS[c] || c; }).replace(/×/g, SIGNS['×']).replace(EMOJI, '');
}

function plain(html) {
  return shown(html.replace(/<(style|script)[\s\S]*?<\/\1>/gi, '').replace(/\[sound:[^\]]*\]|\[anki:[^\]]*\]/g, '')
    .replace(/<a\b[^>]*\bclass=["']?hint\b[\s\S]*?<\/a>/gi, '') // what's there to press for a hint
    .replace(/<img\b[^>]*>/gi, ' ' + PICTURE + ' ').replace(/<rt\b[^>]*>([\s\S]*?)<\/rt>/gi, '[$1]')
    .replace(/\\[()[\]]/g, '') // MathJax's marks
    .replace(/<sup\b[^>]*>/gi, '^').replace(/<(br|hr|\/?(div|p|li|tr|h\d|ul|ol|table))\b[^>]*>/gi, '\n').replace(/<\/t[dh]>/gi, ' ').replace(/<[^>]*>/g, '')
    .replace(/&(#x[0-9a-f]+|#\d+|[a-z][a-z0-9]*);/gi, sign))
    .replace(/[ \t\u00a0]+/g, ' ').replace(/ ?[\r\n]+ ?/g, '\n').replace(/\n{2,}/g, '\n').trim();
}

// Cut at a word, if it's too long.
function short(s) {
  if (s.length <= MOST) return s;
  var cut = s.substring(0, MOST - 1);
  return cut.substring(0, Math.max(cut.lastIndexOf(' '), cut.lastIndexOf('\n'), MOST / 2)).trim() + '…';
}

// The words of a cloze card's own gaps, with any others inside them.
function gaps(html) {
  var out = [], depth = 0, from = 0, tag = /<(\/?)span\b([^>]*)>/gi;
  for (var m = tag.exec(html); m; m = tag.exec(html)) {
    if (m[1]) { if (depth && !--depth) out.push(plain(html.substring(from, m.index))); }
    else if (depth) depth++;
    else if (/class=["']?cloze["']?(\s|$)/i.test(m[2])) { depth = 1; from = tag.lastIndex; }
  }
  return out;
}

// Only what the answer adds: what comes after the line Anki puts under the question, or a cloze card's own words.
function back(question, answer) {
  var line = /<hr[^>]*id=["']?answer["']?[^>]*>/i.exec(answer), own = gaps(answer);
  if (line) return plain(answer.substring(line.index + line[0].length));
  if (own.length) return own.join(', ');
  var front = plain(question), all = plain(answer);
  return all.indexOf(front) === 0 ? all.substring(front.length).trim() : all;
}

// { front, back }, or null for a card with a side that has no words, like only a picture.
function sides(question, answer) {
  var f = plain(question.replace(/<div\b[^>]*\bclass=["']?hint\b[\s\S]*?<\/div>/gi, '')), b = back(question, answer);
  function wordy(s) { return s.split(PICTURE).join('').trim(); }
  return wordy(f) && wordy(b) ? { front: short(f), back: short(b) } : null;
}

module.exports = { plain: plain, sides: sides };
