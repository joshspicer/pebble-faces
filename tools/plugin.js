// node tools/plugin.js <plugin's folder> — a plugin's script and settings page are each one file in its .pbw, so this writes them from
// its src/plugin: plugin.js, with every module src/plugin/index.js requires, and config.html, which draws the settings the plugin sends it.
var fs = require('fs'), path = require('path');
var shell = require('../core/js/settings_shell'), page = require('../core/js/settings_page');

var folder = path.resolve(process.argv[2]), modules = [], numbers = {};

function add(file) {
  if (file in numbers) return numbers[file];
  var n = numbers[file] = modules.length;
  modules.push('');
  modules[n] = 'function (require, module, exports) {\n' + fs.readFileSync(file, 'utf8').replace(/require\('(\.[^']+)'\)/g, function (all, to) {
    return 'require(' + add(path.resolve(path.dirname(file), to) + '.js') + ')';
  }) + '\n}';
  return n;
}
var entry = add(path.join(folder, 'src/plugin/index.js'));
fs.writeFileSync(path.join(folder, 'plugin.js'), '(function (modules) {\n  var made = [];\n  function require(n) {\n' +
  '    if (!made[n]) { made[n] = { exports: {} }; modules[n](require, made[n], made[n].exports); }\n    return made[n].exports;\n  }\n  require(' + entry + ');\n})([' +
  modules.join(', ') + ']);\n');

// Runs in the page: draws what the plugin says, once it's up, and again with what it found when that's saved, or a button is pressed.
function draw(now) { draw.words = pageScript(now.sections, now.values); }
// With a text that's live, it and the options are said again as something's changed.
function changed(values) {
  if (document.querySelector('.live')) Pebble.sendMessage('plugin', { draft: values }).then(function (now) { draw.words(now.sections); });
}
function send(message, saying, before, after) {
  saying.textContent = before;
  Pebble.sendMessage('plugin', message).then(function (now) {
    draw(now);
    if (after) saying.textContent = after;
  }, function () { saying.textContent = 'That didn\u2019t work. Try again'; });
  document.getElementById('settings').oninput = function () { document.getElementById('save').textContent = 'Save'; };
}
function finish(values) { send({ save: values }, document.getElementById('save'), 'Saving\u2026', 'Saved'); }
function press(s, values, saying) {
  if (!s.pick) { send({ save: values, press: s.id }, saying, 'One moment\u2026'); return; }
  Pebble.showOpenFilePicker().then(function (files) {
    send({ save: values, press: s.id, file: files[0].id }, saying, 'Reading it\u2026 A big one takes a minute');
  }, function (e) {
    if (e.name !== 'AbortError') saying.textContent = e.name === 'NotAllowedError' ? 'Allow it to read files in the Pebble app first' : 'The file couldn\u2019t be opened';
  });
}
function start() {
  Pebble.addEventListener('ready', function (e) {
    if (e.target === 'plugin') Pebble.sendMessage('plugin', {}).then(draw);
  });
}
var name = JSON.parse(fs.readFileSync(path.join(folder, 'package.json'), 'utf8')).pebble.displayName;
fs.writeFileSync(path.join(folder, 'config.html'), shell.html(name, '', '<div id="settings"></div>', [draw, changed, send, finish, press, page.pageScript, start], []));
