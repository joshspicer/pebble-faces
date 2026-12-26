"""Publishes faces to the Pebble store. .github/workflows/publish.yml runs it for every face whose version is new:

    release.py build <folder>       runs the tests and builds every face into <folder>, a .pbw each
    release.py publish <folder>     uploads those whose version has no tag yet, and tags each <face>-<version>

By hand, `release.py first <face>` does both for one that isn't on the store: a workflow may add releases to a listing
but not make one, so the first is published signed in (`pebble login`), from a clean checkout of main.
A release is the version in the face's package.json, its screenshots/gabbro_*.png and its description.txt.
"""
import json
import os
import shutil
import subprocess
import sys
import tempfile
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
FACES = ROOT / 'faces'
SOURCE = 'https://github.com/joshspicer/pebble-faces'
STORE = 'https://appstore-api.repebble.com/api/v1/apps/uuid/'


def run(*command, cwd=ROOT, env=None):
    done = subprocess.run(command, cwd=cwd, env=env and {**os.environ, **env}, capture_output=True, text=True, stdin=subprocess.DEVNULL)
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


def token():
    """In a workflow, what signs it in to the store: a fresh one, as each lasts minutes. pebble publish asks for its own."""
    url, bearer = os.getenv('ACTIONS_ID_TOKEN_REQUEST_URL'), os.getenv('ACTIONS_ID_TOKEN_REQUEST_TOKEN')
    if not url:
        return None
    answer = run('curl', '-fsS', '-H', f'Authorization: bearer {bearer}', f'{url}&audience=https://appstore-api.repebble.com')
    return {'PEBBLE_FIREBASE_ID_TOKEN': json.loads(answer)['value']}


def package(face, to):
    """The built .pbw, without the source map: it isn't used, and has this machine's folders in it."""
    folder = FACES / face
    shutil.rmtree(folder / 'build', ignore_errors=True)
    if 'warning: ' in (log := run('pebble', 'build', cwd=folder)).replace('ld: warning', ''):
        sys.exit(log)
    with zipfile.ZipFile(folder / 'build' / f'{face}.pbw') as built, zipfile.ZipFile(to, 'w', zipfile.ZIP_DEFLATED) as out:
        for item in built.infolist():
            data = built.read(item)
            if item.filename.endswith('.js.map'):
                continue
            if b'/Users/' in data or b'/home/' in data:
                sys.exit(f'{item.filename} has a local path in it')
            out.writestr(item, data)


def details(face):
    folder, info = FACES / face, json.loads((FACES / face / 'package.json').read_text())
    shots, about = sorted(folder.glob('screenshots/gabbro_*.png')), (folder / 'description.txt').read_text().strip()
    if not shots or not about:
        sys.exit(f'{face} needs screenshots and a description')
    return info['pebble']['displayName'], info['version'], info['pebble']['uuid'], shots, about


def build(faces, out):
    for test in sorted((ROOT / 'tests').glob('*.test.js')):
        run('node', str(test))
    out.mkdir(parents=True, exist_ok=True)
    for face in faces:
        name, version = details(face)[:2]
        package(face, out / f'{face}.pbw')
        print(f'{name} {version}: built')


def publish(face, pbw, first=False):
    name, version, uuid, shots, about = details(face)
    tag, (live, _) = f'{face}-{version}', listed(uuid)
    if live == version:
        sys.exit(f'{name} {version} is on the store already, without its tag {tag}')
    if not live and not first:
        sys.exit(f'{name} has no listing yet: publish the first release by hand (release.py first {face})')
    # From a folder of its own: the store tool wants a project, and takes nothing else from this one.
    with tempfile.TemporaryDirectory() as temp:
        for needed in ('package.json', 'wscript'):
            shutil.copy(FACES / face / needed, temp)
        (Path(temp) / 'src').mkdir()
        run('pebble', 'publish', '--pbw', str(pbw.resolve()), '--non-interactive', '--is-published', '--no-gif-all-platforms',
            '--name', name, '--version', version, '--description', about, '--source', SOURCE,
            '--release-notes', f'{SOURCE}/releases/tag/{tag}', '--replace-screenshots', '--screenshots', *map(str, shots), cwd=temp)
    if live:  # publishing only writes a new listing's description
        run('pebble', 'app-update', '--uuid', uuid, '--description', about, '--source', SOURCE, env=token())
    now, address = listed(uuid)
    if now != version:
        sys.exit(f'{name} {version} was sent, but the store does not list it')
    run('gh', 'release', 'create', tag, str(pbw), *map(str, shots), '--target', run('git', 'rev-parse', 'HEAD').strip(),
        '--title', f'{name} {version}', '--notes', f'On the Pebble store: {address}')
    print(f'{name} {version} is live: {address}')


command, argument = (sys.argv + ['', ''])[1:3]
every = sorted(p.parent.name for p in FACES.glob('*/package.json'))
if command == 'build':
    build(every, Path(argument))
elif command == 'publish':
    tags = run('git', 'ls-remote', '--tags', 'origin')
    new = [f for f in every if f'refs/tags/{f}-{details(f)[1]}\n' not in tags]
    print('New versions:', ', '.join(new) or 'none')
    failed = []
    for face in new: # one that fails doesn't hold the others up
        try:
            publish(face, Path(argument) / f'{face}.pbw')
        except SystemExit as e:
            failed.append(face)
            print(f'::error::{e}')
    sys.exit(1 if failed else 0)
elif command == 'first' and argument in every:
    if run('git', 'status', '--porcelain'):
        sys.exit('commit first')
    with tempfile.TemporaryDirectory() as temp:
        build([argument], Path(temp))
        publish(argument, Path(temp) / f'{argument}.pbw', first=True)
else:
    sys.exit(__doc__)
