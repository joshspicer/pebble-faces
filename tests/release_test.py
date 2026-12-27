"""What tools/release.py would send the store for every face and plugin, by the store tool's own checks; nothing is sent. Run it with the
Python the tool has, on what `release.py build <folder>` made: python tests/release_test.py <folder>"""
import sys, tempfile, shutil, os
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
    args = parser.parse_args(release.upload(name, pbw)[1:])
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

# One the store has no listing for, one it answers nonsense about and one whose upload fails don't hold up the next.
names, sent = list(release.FOLDERS)[:4], []
release.FOLDERS = {n: release.FOLDERS[n] for n in names}
uuids = {n: release.details(n)[2] for n in names}
answers = {names[0]: '{"data": []}\n200', names[1]: '{}\n200', names[2]: '\n500', names[3]: '{"data": []}\n200'}


def stub(*command, cwd=None, env=None):
    if command[0] == 'curl':
        name = next(n for n in names if uuids[n] in command[-1])
        sent.append(name)
        return answers[name]
    assert command[:2] == ('git', 'ls-remote'), command
    return ''


release.run = stub
try:
    release.main('publish', sys.argv[1])
except SystemExit as e:
    assert e.code == 1
assert sent == names, sent
print('ok one that fails holds up none of the others')
