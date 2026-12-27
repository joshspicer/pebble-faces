// node tools/plugin.js <plugin's folder> — a plugin's script and settings page are each one file in its .pbw, so this writes them from
// its src/plugin: plugin.js, with every module src/plugin/index.js requires, and config.html, which draws the settings the plugin sends it.
var fs = require('fs'), path = require('path');
var shell = require('../core/js/settings_shell'), page = require('../core/js/settings_page');

var folder = path.resolve(process.argv[2]), modules = [], numbers = {};

function add(file) {
  if (file in numbers) return numbers[file];
  var n = numbers[file] = modules.length;
  modules.push('');
  modules[n] = 'function (require, module) {\n' + fs.readFileSync(file, 'utf8').replace(/require\('(\.[^']+)'\)/g, function (all, to) {
    return 'require(' + add(path.resolve(path.dirname(file), to) + '.js') + ')';
  }) + '\n}';
  return n;
}
var entry = add(path.join(folder, 'src/plugin/index.js'));
fs.writeFileSync(path.join(folder, 'plugin.js'), '(function (modules) {\n  var made = [];\n  function require(n) {\n' +
  '    if (!made[n]) { made[n] = { exports: {} }; modules[n](require, made[n]); }\n    return made[n].exports;\n  }\n  require(' + entry + ');\n})([' +
  modules.join(', ') + ']);\n');

// Runs in the page: draws what the plugin says, once it's up, and again with what it found when that's saved.
function finish(values) {
  var button = document.getElementById('save');
  button.textContent = 'Saving…';
  Pebble.sendMessage('plugin', { save: values }).then(function (now) {
    pageScript(now.sections, now.values);
    button.textContent = 'Saved';
  }, function () { button.textContent = 'Not saved. Try again'; });
  document.getElementById('settings').oninput = function () { button.textContent = 'Save'; };
}
function start() {
  Pebble.addEventListener('ready', function (e) {
    if (e.target === 'plugin') Pebble.sendMessage('plugin', {}).then(function (now) { pageScript(now.sections, now.values); });
  });
}
var name = JSON.parse(fs.readFileSync(path.join(folder, 'package.json'), 'utf8')).pebble.displayName;
fs.writeFileSync(path.join(folder, 'config.html'), shell.html(name, '', '<div id="settings"></div>', [finish, page.pageScript, start], []));
