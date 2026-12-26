"""Publishes a face to the Pebble store: python3 tools/release.py <face>... (--check to stop before the store).

Runs the tests, builds from a clean folder, and uploads faces/<face>/screenshots/gabbro_*.png and description.txt as
the version in package.json, which must be new; then tags it <face>-<version>. The first release makes the listing.
Signed in with `pebble login`: a workflow can't make a listing, and this repo is private. Commit first.
"""
import json
import shutil
import subprocess
import sys
import tempfile
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
STORE = 'https://appstore-api.repebble.com/api/v1/apps/uuid/'
HELD = {'zone', 'question-log', 'lamppost'}  # not for the store yet (README.md)


def run(*command, cwd=ROOT):
    done = subprocess.run(command, cwd=cwd, capture_output=True, text=True, stdin=subprocess.DEVNULL)
    if done.returncode:
        sys.exit(f'{" ".join(command[:3])} failed:\n{(done.stdout + done.stderr)[-1500:]}')
    return done.stdout


def listed(uuid):
    """The version the store has and the listing's address; (None, None) for no listing."""
    body, _, status = run('curl', '-s', '-w', '\n%{http_code}', STORE + uuid).rpartition('\n')
    if status == '404':
        return None, None
    if status != '200':
        sys.exit(f'the store answered {status}')
    found = json.loads(body)['data']
    found = found[0] if isinstance(found, list) else found
    return (found['latest_release']['version'], found['links']['share']) if found else (None, None)


def package(face, to):
    """The built .pbw, without the source map: it isn't used, and has this machine's folders in it."""
    folder = ROOT / 'faces' / face
    shutil.rmtree(folder / 'build', ignore_errors=True)
    if 'warning: ' in (log := run('pebble', 'build', cwd=folder)).replace('ld: warning', ''):
        sys.exit(log)
    with zipfile.ZipFile(folder / 'build' / f'{face}.pbw') as built, zipfile.ZipFile(to, 'w', zipfile.ZIP_DEFLATED) as out:
        for item in built.infolist():
            data = built.read(item)
            if item.filename.endswith('.js.map'):
                continue
            if b'/Users/' in data:
                sys.exit(f'{item.filename} has a local path in it')
            out.writestr(item, data)


faces, check = [a for a in sys.argv[1:] if a != '--check'], '--check' in sys.argv
if not check and run('git', 'status', '--porcelain'):
    sys.exit('commit first')
for test in sorted((ROOT / 'tests').glob('*.test.js')):
    run('node', str(test))
for face in faces:
    folder, info = ROOT / 'faces' / face, json.loads((ROOT / 'faces' / face / 'package.json').read_text())
    name, version, uuid = info['pebble']['displayName'], info['version'], info['pebble']['uuid']
    if face in HELD:
        sys.exit(f'{name} is held back from the store')
    shots, about = sorted(folder.glob('screenshots/gabbro_*.png')), (folder / 'description.txt').read_text().strip()
    live = listed(uuid)[0]
    if not shots or not about or live == version:
        sys.exit(f'{name} {version}: {"already live" if live == version else "needs screenshots and a description"}')
    # From a folder of its own, as the store tool offers the git remote as the source, and this one is private.
    with tempfile.TemporaryDirectory() as temp:
        pbw = Path(temp) / f'{face}.pbw'
        package(face, pbw)
        for needed in ('package.json', 'wscript'):
            shutil.copy(folder / needed, temp)
        (Path(temp) / 'src').mkdir()
        if check:
            print(f'{name} {version}: ready ({pbw.stat().st_size} bytes)')
            continue
        run('pebble', 'publish', '--pbw', str(pbw), '--non-interactive', '--is-published', '--no-gif-all-platforms',
            '--name', name, '--version', version, '--description', about, '--replace-screenshots', '--screenshots', *map(str, shots), cwd=temp)
    now, address = listed(uuid)
    if now != version:
        sys.exit(f'{name} {version} was sent, but the store does not list it')
    run('git', 'tag', f'{face}-{version}')
    run('git', 'push', '-q', 'origin', f'{face}-{version}')
    print(f'{name} {version} is live: {address}')
