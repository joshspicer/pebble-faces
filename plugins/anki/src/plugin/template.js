// A card's question and answer in HTML, from its note's fields and its type's templates (docs.ankiweb.net/templates/fields.html).

// One card's gaps in a cloze note: its own is asked for, or answered, and the others are just their words. The innermost first, as they nest.
function cloze(html, n, answer) {
  var own = false, inner = /\{\{c([\d,]+)::((?:(?!\{\{c[\d,]+::)[\s\S])*?)\}\}/;
  for (var m = inner.exec(html); m; m = inner.exec(html)) {
    var parts = m[2].split('::'), mine = m[1].split(',').map(Number).indexOf(n) >= 0, words = parts[0];
    if (/^image-occlusion:/.test(m[2])) words = ''; // a shape over a picture
    own = own || mine;
    if (mine && words) words = '<span class="cloze">' + (answer ? words : '[' + (parts[1] || '...') + ']') + '</span>';
    html = html.substring(0, m.index) + words + html.substring(m.index + m[0].length);
  }
  return own ? html : '';
}

function filtered(value, filter, card, answer) {
  if (filter === 'cloze' || filter === 'cloze-only') return cloze(value, card.n, answer);
  if (filter === 'type') return answer ? value : '';
  if (filter === 'hint') return answer ? value : '';
  if (filter === 'kanji') return value.replace(/ ?([^ >]+?)\[(?!sound:).*?\]/g, '$1');
  if (filter === 'kana') return value.replace(/ ?([^ >]+?)\[(?!sound:)(.*?)\]/g, '$2');
  return value; // text, furigana, and add-ons' own
}

// `fields` is { name: html }; a card's `n` is which cloze it is.
function render(template, fields, card, front) {
  var answer = front !== undefined;
  function value(name) { return name in fields ? fields[name] : ''; }
  function shows(name) {
    var c = /^c(\d+)$/.exec(name);
    return c && !(name in fields) ? Number(c[1]) === card.n : !!value(name).replace(/<\/?(br|div)\s*\/?>|&nbsp;|\s/gi, '');
  }
  var section = /\{\{([#^])\s*([^{}]+?)\s*\}\}((?:(?!\{\{[#^])[\s\S])*?)\{\{\/\s*\2\s*\}\}/, m; // one with none inside
  template = template.replace(/<!--[\s\S]*?-->/g, '');
  while ((m = section.exec(template))) {
    template = template.substring(0, m.index) + (shows(m[2]) === (m[1] === '#') ? m[3] : '') + template.substring(m.index + m[0].length);
  }
  return template.replace(/\{\{([^{}]*)\}\}/g, function (all, inside) {
    var filters = inside.split(':').map(function (s) { return s.trim(); }), name = filters.pop();
    if (name === 'FrontSide') return front || '';
    return filters.reverse().reduce(function (v, f) { return filtered(v, f, card, answer); }, value(name));
  });
}

// { question, answer } of a card: template is { front, back }.
function sides(template, fields, card) {
  var q = render(template.front, fields, card);
  return { question: q, answer: render(template.back, fields, card, q) };
}

module.exports = { sides: sides };
