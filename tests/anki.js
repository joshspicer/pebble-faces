// A stand-in for desktop Anki with AnkiConnect, with made-up cards: it answers what plugins/anki asks in the same form as the real one
// (recorded from Anki 26.11). `node tests/anki.js <port> [scene]` serves it on this computer, for the emulator.
var CSS = '<style>.card {\n    font-size: 20px;\n}\n</style>';
var CARDS = [ // deck, question, answer (null for a cloze card, with its gap in {}), kind, how many days it's known for, a new one's position
  ['Italiano', 'cavarsela', 'to get by<br><i>Me la cavo.</i>', 'review', 30], ['Italiano', 'magari', 'maybe, if only', 'learn', 0],
  ['Italiano', 'lo sciopero', 'the strike', 'review', 8], ['Italiano', 'comunque', 'anyway, however', 'review', 45], ['Italiano', 'il binario', 'the platform', 'new', 0],
  ['Italiano', 'dai!', 'come on!', 'new', 0], ['Italiano', 'boh', 'I&nbsp;dunno', 'known', 90],
  ['FAA::Weather', 'Fogs that need wind: {advection} and {upslope}', null, 'review', 25], ['FAA::Weather', 'Cloud that brings lightning and hail', 'Cumulonimbus', 'review', 12],
  ['FAA', 'Night VFR fuel reserve', '<b>45</b> minutes', 'review', 60], ['FAA', 'Lost your radio. Squawk what?', '7600', 'review', 3],
  ['FAA', 'Class A starts at', '18,000 ft MSL', 'new', 0], ['FAA', '<img src="sign.png">', 'A taxiway', 'review', 5], ['FAA', 'Least visibility for aerobatics', '3 miles', 'known', 40]];

function anki(options) {
  options = options || {};
  var id = 1798345211000, cards = [], closed = false, at = 0, day = [];
  (options.cards || CARDS).forEach(function (c) {
    var note = ++id, gaps = c[2] === null ? c[1].match(/\{[^}]+\}/g).length : 1;
    for (var i = 0; i < gaps; i++) cards.push({ id: ++id, note: note, deck: c[0], front: c[1], back: c[2], gap: i, kind: c[3], days: c[4], at: c[5] === undefined ? note : c[5], reps: c[3] === 'new' ? 0 : 4, due: 0 });
  });
  for (var i = 1; i < 100; i++) {
    var d = new Date(Date.now() - 4 * 3600000 - i * 86400000);
    if (i % 6 !== 4) day.push([d.toLocaleDateString('sv'), 8 + i * 7 % 31]);
  }
  var today = 0;

  function html(c, answered) {
    if (c.back !== null) return CSS + c.front + (answered ? '\n\n<hr id=answer>\n\n' + c.back : '');
    var n = -1;
    return CSS + c.front.replace(/\{([^}]+)\}/g, function (all, w) {
      n++;
      return n === c.gap ? '<span class="cloze"' + (answered ? '' : ' data-cloze="' + w + '"') + ' data-ordinal="' + (n + 1) + '">' + (answered ? w : '[...]') + '</span>'
        : '<span class="cloze-inactive" data-ordinal="' + (n + 1) + '">' + w + '</span>';
    }) + (answered ? '<br>\n' : '');
  }
  function within(c, name) { return c.deck === name || c.deck.indexOf(name + '::') === 0; }
  function names() {
    var out = { Default: 1 };
    cards.forEach(function (c) { var at = ''; c.deck.split('::').forEach(function (p) { at += (at ? '::' : '') + p; if (!out[at]) out[at] = 1798345200000 + Object.keys(out).length; }); });
    return out;
  }
  // How many of a kind a deck gives today: `limits` has the most new ones for some decks, each for those in it too.
  function count(name, kind) {
    var own = cards.filter(function (c) { return c.deck === name && c.kind === kind; }).length, all = names(), most = kind === 'new' && (options.limits || {})[name];
    for (var n in all) if (n.indexOf(name + '::') === 0 && n.slice(name.length + 2).indexOf('::') < 0) own += count(n, kind);
    return typeof most === 'number' ? Math.min(most, own) : own;
  }
  // What it has a wearer do, in order: a deck's own cards before those of the decks in it, the new ones by their position.
  function queue(name) {
    var given = {}, limits = options.limits || {};
    function above(c) { return c.deck.split('::').map(function (p, i, all) { return all.slice(0, i + 1).join('::'); }); }
    return ['learn', 'review', 'new'].reduce(function (out, kind) {
      return out.concat(cards.filter(function (c) { return within(c, name) && c.kind === kind; }).sort(function (a, b) {
        return a.deck < b.deck ? -1 : a.deck > b.deck ? 1 : (kind === 'new' && a.at - b.at) || a.id - b.id;
      }).filter(function (c) {
        if (kind !== 'new') return true;
        if (above(c).some(function (d) { return d in limits && (given[d] || 0) >= limits[d]; })) return false;
        above(c).forEach(function (d) { given[d] = (given[d] || 0) + 1; });
        return true;
      }));
    }, []).map(function (c) { return c.id; });
  }
  function find(query) {
    function named(m) { return (query.match(m) || []).map(function (d) { return d.slice(d.indexOf('"') + 1, -1).replace(/\\(.)/g, '$1'); }); }
    var decks = named(/(?:^|[ (])deck:"[^"]*"/g), not = named(/-deck:"[^"]*"/g), most = /prop:pos<=(\d+)/.exec(query);
    return cards.filter(function (c) {
      return !not.some(function (d) { return c.deck.indexOf(d.slice(0, -1)) === 0; }) && (!most || c.at <= Number(most[1])) && (!decks.length || decks.some(function (d) { return within(c, d); })) &&
        (!/ is:due/.test(query) || c.kind === 'review' || c.kind === 'learn') && (!/ is:learn/.test(query) || c.kind === 'learn') &&
        (!/-is:learn/.test(query) || c.kind !== 'learn') && (!/ is:new/.test(query) || c.kind === 'new') && (!/prop:ivl/.test(query) || c.days >= 21);
    }).map(function (c) { return c.id; });
  }
  function card(n) { return cards.filter(function (c) { return c.id === n; })[0]; }
  var ACTIONS = {
    deckNamesAndIds: names,
    getDeckStats: function (p) {
      var out = {}, all = names();
      p.decks.forEach(function (d) { out[all[d]] = { deck_id: all[d], name: d, new_count: count(d, 'new'), learn_count: count(d, 'learn'), review_count: count(d, 'review') }; });
      return out;
    },
    findCards: function (p) { return find(' ' + p.query); },
    cardsInfo: function (p) {
      return p.cards.map(function (n) {
        var c = card(n);
        return c ? { cardId: c.id, note: c.note, deckName: c.deck, reps: c.reps, queue: ['new', 'learn'].indexOf(c.kind) < 0 ? 2 : ['new', 'learn'].indexOf(c.kind), due: c.kind === 'new' ? c.at : c.due, question: html(c, false), answer: html(c, true) } : {};
      });
    },
    getNumCardsReviewedByDay: function () { return (today ? [[new Date(Date.now() - 4 * 3600000).toLocaleDateString('sv'), today]] : []).concat(day); },
    answerCards: function (p) {
      return p.answers.map(function (a) {
        var c = card(a.cardId);
        if (!c) return false;
        c.reps++;
        today++;
        c.kind = a.ease === 1 ? 'learn' : 'known';
        c.due = Math.floor(Date.now() / 1000) + 60;
        out.graded.push([c.front, a.ease]);
        return true;
      });
    }
  };
  // As plugins/anki/addon answers, with the grades' own times.
  if (options.addon) ACTIONS.gradeCards = function (p) {
    return p.grades.map(function (g) {
      var c = card(Number(g.card));
      if (!c) return 'gone';
      if (!g.ease) { // back as it was
        if (!c.was || c.was.at !== g.at) return 'late';
        out.log = out.log.filter(function (l) { return l[0] !== c.id || l[2] !== g.at; });
        out.graded.pop();
        today--;
        Object.assign(c, c.was.card);
        delete c.was;
        return 'back';
      }
      if (typeof g.at !== 'number') return 'failed';
      if (out.log.some(function (l) { return l[0] === c.id && l[2] === g.at; })) return 'had';
      c.was = { at: g.at, card: { reps: c.reps, kind: c.kind, due: c.due, last: c.last } };
      out.log.push([c.id, g.ease, g.at]);
      if (g.at <= (c.last || 0)) return 'logged';
      c.last = g.at;
      ACTIONS.answerCards({ answers: [{ cardId: c.id, ease: g.ease }] });
      return 'graded';
    });
  };
  if (options.addon) ACTIONS.dueCards = function (p) {
    if (options.redo) return null; // there's something it can't put back
    var out = {};
    p.decks.forEach(function (d) { out[d] = queue(d).slice(0, p.most); });
    return out;
  };
  ACTIONS.version = function () { return 6; };
  ACTIONS.sync = function () { if (options.signedOut) throw new Error('sync: auth not configured'); out.synced.push(out.graded.length); return null; };
  function answer(body) {
    if (options.key && body.key !== options.key) return { result: null, error: 'valid api key must be provided' };
    out.asked.push(body.action);
    if (!ACTIONS[body.action]) return { result: null, error: 'unsupported action' };
    try { return { result: ACTIONS[body.action](body.params), error: null }; } catch (e) { return { result: null, error: e.message }; }
  }
  var out = { graded: [], asked: [], log: [], synced: [], card: card, cards: cards, close: function (yes) { closed = yes; },
    post: function (body) { // no more than five wait on the real one
      if (closed || at >= 5) return Promise.reject(new Error('No answer'));
      at++;
      return new Promise(function (done) { setImmediate(done); }).then(function () { at--; return JSON.parse(JSON.stringify(answer(body))); });
    } };
  return out;
}

module.exports = anki;
if (require.main === module) {
  var LONG = new Array(9).join('A long sentence with many words. '), scene = process.argv[3];
  var SCENES = { done: CARDS.map(function (c) { return c.slice(0, 3).concat('known', c[4]); }),
    long: [['A', 'First', 'one', 'review', 9], ['A', LONG, LONG, 'review', 9], ['A', 'precipitevolissimevolmente', 'come si dice?<br>perché, più, così, è', 'review', 9], ['A', 'W', 'M', 'review', 9],
      ['A', 'Name the five hazardous attitudes', '<ul><li>Anti-authority</li><li>Impulsivity</li><li>Invulnerability</li><li>Macho</li><li>Resignation</li></ul>', 'review', 9],
      ['A', 'https://example.com/averyverylongaddress/withoutspaces', '2<sup>10</sup> &lt; 1,025 &amp; so on', 'review', 9],
      ['A', 'Count to twelve', 'one<br>two<br>three<br>four<br>five<br>six<br>seven<br>eight<br>nine<br>ten<br>eleven<br>twelve', 'review', 9]],
    signs: [['A', 'caff&eacute; l&rsquo;&Egrave; &ldquo;s&igrave;&rdquo; &ne; &le; &ge; &asymp; &infin; &radic; &int; &part; &prod; &sum; &loz;', '&euro; &pound; &yen; &cent; &trade; &reg; &copy; &bull; &dagger; &Dagger; &permil; &fnof; &lsaquo;a&rsaquo; &laquo;b&raquo; &frac12; &sup2; &micro; &para; &sect; &circ; &tilde; &OElig; &Scaron; &Yuml; &sbquo; &bdquo; &hellip;', 'review', 9],
      ['A', 'Buongiorno 😀 a tutti 👩‍🚀', 'Good morning 🎉 everyone', 'review', 9], ['A', 'Area of a 3×4 room, in m²', '12 ⇒ 2₂ α ✓', 'review', 9],
      ['A', 'WWWWWWWWWWWWWWWWWWWWWWWWWWWWWW', 'Donaudampfschifffahrtsgesellschaftskapitänsmütze', 'review', 9],
      ['A', 'Where are the charts?', 'https://example.com/a-very-long/address?of=something&that=goes_on/and/on', 'review', 9],
      ['A', 'The word {Rindfleischetikettierungsüberwachungsaufgabenübertragungsgesetz} is long', null, 'review', 9]] };
  SCENES.few = SCENES.plain = CARDS.slice(1, 4); // `plain` is without our add-on
  var there = anki({ addon: scene !== 'plain', key: scene === 'key' ? 'test' : '', cards: SCENES[scene] });
  require('http').createServer(function (request, response) {
    var body = '';
    request.on('data', function (d) { body += d; });
    request.on('end', function () {
      var asked = JSON.parse(body || '{}');
      if (/^(answerCards|gradeCards|sync)$/.test(asked.action)) console.log(JSON.stringify(asked.params));
      there.post(asked).then(function (a) { response.end(JSON.stringify(a)); });
    });
  }).listen(Number(process.argv[2]), '127.0.0.1');
}
