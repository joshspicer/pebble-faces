// A card's HTML as a watch can show it: plain text, a line for each of its lines.
var MOST = 160; // letters of a side
var NAMED = { nbsp: ' ', amp: '&', lt: '<', gt: '>', quot: '"', apos: '\'', hellip: '…', ndash: '–', mdash: '—', deg: '°', times: '×', rarr: '→' };

function plain(html) {
  return html.replace(/<(style|script)[\s\S]*?<\/\1>/gi, '').replace(/\[sound:[^\]]*\]|\[anki:[^\]]*\]/g, '')
    .replace(/\\[()[\]]/g, '') // MathJax's marks
    .replace(/<sup\b[^>]*>/gi, '^').replace(/<(br|hr|\/?(div|p|li|tr|h\d|ul|ol|table))\b[^>]*>/gi, '\n').replace(/<\/t[dh]>/gi, ' ').replace(/<[^>]*>/g, '')
    .replace(/&#x([0-9a-f]+);/gi, function (all, n) { return String.fromCodePoint(parseInt(n, 16)); })
    .replace(/&#(\d+);/g, function (all, n) { return String.fromCodePoint(Number(n)); })
    .replace(/&([a-z]+);/gi, function (all, n) { return NAMED[n.toLowerCase()] || all; })
    .replace(/[ \t\u00a0]+/g, ' ').replace(/ ?[\r\n]+ ?/g, '\n').replace(/\n{2,}/g, '\n').trim();
}

// Cut at a word, if it's too long.
function short(s) {
  if (s.length <= MOST) return s;
  var cut = s.substring(0, MOST - 1);
  return cut.substring(0, Math.max(cut.lastIndexOf(' '), cut.lastIndexOf('\n'), MOST / 2)).trim() + '…';
}

// Only what the answer adds: what comes after the line Anki puts under the question, or a cloze card's own words.
function back(question, answer) {
  var line = /<hr[^>]*id=["']?answer["']?[^>]*>/i.exec(answer), gaps = [];
  if (line) return plain(answer.substring(line.index + line[0].length));
  answer.replace(/<span class=["']?cloze["']?(?=[\s>])[^>]*>([\s\S]*?)<\/span>/gi, function (all, words) { gaps.push(plain(words)); });
  if (gaps.length) return gaps.join(', ');
  var front = plain(question), all = plain(answer);
  return all.indexOf(front) === 0 ? all.substring(front.length).trim() : all;
}

// { front, back }, or null for a card with a side that has no words, like a picture.
function sides(question, answer) {
  var f = short(plain(question)), b = short(back(question, answer));
  return f && b ? { front: f, back: b } : null;
}

module.exports = { plain: plain, sides: sides };
