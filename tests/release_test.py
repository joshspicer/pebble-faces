"""What tools/release.py would send the store for every face and plugin, by the store tool's own checks; nothing is sent. Run it with the
Python the tool has, on what `release.py build <folder>` made: python tests/release_test.py <folder>"""
import contextlib, io, json, sys, tempfile, shutil, os
from pathlib import Path

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parent.parent / 'tools'))
import release
from pebble_tool import commands  # noqa: the commands register themselves
from pebble_tool.commands.publish import PublishCommand
from pebble_tool.sdk.project import PebbleProject
import argparse

for name, folder in release.FOLDERS.items():
    pbw = Path(sys.argv[1]) / f'{name}.pbw'
    parser = argparse.ArgumentParser()
    PublishCommand.add_parser(parser.add_subparsers())
    args = parser.parse_args(release.upload(name, pbw, first=True)[1:])
    assert args.name and args.description and args.source, name
    with tempfile.TemporaryDirectory() as temp:
        for needed in ('package.json', 'wscript'):
            shutil.copy(folder / needed, temp)
        (Path(temp) / 'src').mkdir()
        os.chdir(temp)
        found = PublishCommand._extract_pbw_metadata(str(pbw.resolve()), PebbleProject())
    command = PublishCommand()
    gifs, shots = command._collect_screenshot_assets(args, found, allow_skip=True)
    command._gate_replace_screenshots(args, gifs, shots)
    want = 'watchface' if folder.parent.name == 'faces' else 'watchapp' if (folder / 'src/c').exists() else 'plugin'
    assert found['app_type'] == want and bool(shots) == (want != 'plugin') and found['version'] == release.details(name)[1], (name, found)
    print('ok', name, found['app_type'], len(shots), 'screenshots')

# A workflow's release sends no text, which the store takes only by hand: it says so if the listing's differs. One the store has no listing
# for, one it answers nonsense about and one whose upload fails don't hold up the next.
names = list(release.FOLDERS)[:5]
release.FOLDERS = {n: release.FOLDERS[n] for n in names}
uuids, last = {n: release.details(n)[2] for n in names}, names[4]
ran, live = [], {'version': '0.0.0'}


def listing(name):
    title = release.details(name)[0]
    return {'title': title, 'description': 'as it was', 'latest_release': live, 'links': {'share': 'https://store.test/' + name}}


def answer(address):
    if 'token.test' in address:
        return '{"value": "short-lived"}'
    if address.endswith('/developer/me'):
        return json.dumps({'app_lookup': {'by_app_uuid': {uuids[last].upper(): 'id', 'another-app': 'id'}}})
    name = next(n for n in names if uuids[n] in address)
    return {names[0]: '{"data": []}\n200', names[1]: '{}\n200', names[2]: '\n500'}.get(name) or json.dumps({'data': [listing(name)]}) + '\n200'


def stub(*command, cwd=None):
    ran.append(command)
    if command[0] == 'curl':
        return answer(command[-1])
    if command[:2] == ('pebble', 'publish'):
        if f'{names[3]}.pbw' in command[3]:
            sys.exit('refused')
        live['version'] = command[command.index('--version') + 1]
    return ''


release.run = stub
os.environ.update(ACTIONS_ID_TOKEN_REQUEST_URL='https://token.test/?v=1', ACTIONS_ID_TOKEN_REQUEST_TOKEN='x')
said = io.StringIO()
try:
    with contextlib.redirect_stdout(said):
        release.main('publish', sys.argv[1])
except SystemExit as e:
    assert e.code == 1
said = said.getvalue()
asked = [c[-1].rpartition('/')[2] for c in ran if c[0] == 'curl' and c[-1].startswith(release.STORE)]
assert asked == [uuids[n] for n in names] + [uuids[last]], asked
print('ok one that fails holds up none of the others')

sends = [c for c in ran if c[0] == 'pebble']
assert [c[1] for c in sends] == ['publish'] * 2 and not any(f in c for c in sends for f in ('--name', '--description', '--source')), sends
assert [c[3] for c in ran if c[0] == 'gh'] == [f'{last}-{live["version"]}'], ran
assert f'lists {last}, and 1 not in this repo' in said and f'release.py text {last}' in said, said
print('ok a release of one on the store sends no text, and says when its listing has other text')

ran.clear()
release.main('text', last)
assert [c[1] for c in ran] == ['app-update'] and release.details(last)[4] in ran[0], ran
print('ok its text goes by hand')

# Anything in HOLD is never uploaded, even with no tag yet.
release.HOLD = {last}
ran.clear()
try:
    with contextlib.redirect_stdout(io.StringIO()):
        release.main('publish', sys.argv[1])
except SystemExit as e:
    assert e.code == 1
assert not any(c[:2] == ('pebble', 'publish') and f'{last}.pbw' in c[3] for c in ran), ran
print('ok held plugins are never published')
