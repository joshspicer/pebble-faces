"""Publishes faces and plugins to the Pebble store. .github/workflows/publish.yml runs it for every one whose version is new; a plugin's
name is plugin-<its folder>:

    release.py build <folder>       runs the tests and builds every one into <folder>, a .pbw each
    release.py publish <folder>     uploads those on the store whose version has no tag yet, and tags each <name>-<version>

By hand, `release.py first <name>` does both for one that isn't on the store: a workflow may add releases to a listing
but not make one, so the first is published signed in (`pebble login`), from a clean checkout of main.
A release is the version in its package.json, its screenshots/gabbro_*.png and its description.txt. A plugin with nothing on the watch has
no screenshots. A new listing goes in the `category` its package.json has, or the store tool's own choice.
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
FOLDERS = {**{p.parent.name: p.parent for p in sorted(ROOT.glob('faces/*/package.json'))},
           **{'plugin-' + p.parent.name: p.parent for p in sorted(ROOT.glob('plugins/*/package.json'))}}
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
    if isinstance(found, list):
        found = found[0] if found else None
    return (found['latest_release']['version'], found['links']['share']) if found else (None, None)


def token():
    """In a workflow, what signs it in to the store: a fresh one, as each lasts minutes. pebble publish asks for its own."""
    url, bearer = os.getenv('ACTIONS_ID_TOKEN_REQUEST_URL'), os.getenv('ACTIONS_ID_TOKEN_REQUEST_TOKEN')
    if not url:
        return None
    answer = run('curl', '-fsS', '-H', f'Authorization: bearer {bearer}', f'{url}&audience=https://appstore-api.repebble.com')
    return {'PEBBLE_FIREBASE_ID_TOKEN': json.loads(answer)['value']}


def package(name, to):
    """The built .pbw, without the source map: it isn't used, and has this machine's folders in it."""
    folder = FOLDERS[name]
    shutil.rmtree(folder / 'build', ignore_errors=True)
    if 'warning: ' in (log := run('pebble', 'build', cwd=folder)).replace('ld: warning', ''):
        sys.exit(log)
    with zipfile.ZipFile(folder / 'build' / f'{folder.name}.pbw') as built, zipfile.ZipFile(to, 'w', zipfile.ZIP_DEFLATED) as out:
        for item in built.infolist():
            data = built.read(item)
            if item.filename.endswith('.js.map'):
                continue
            if b'/Users/' in data or b'/home/' in data:
                sys.exit(f'{item.filename} has a local path in it')
            out.writestr(item, data)


def details(name):
    folder = FOLDERS[name]
    info, shots, about = json.loads((folder / 'package.json').read_text()), sorted(folder.glob('screenshots/gabbro_*.png')), folder / 'description.txt'
    about = about.read_text().strip() if about.exists() else ''
    if not about or bool(shots) != (folder / 'src/c').exists():
        sys.exit(f'{name} needs a description, and screenshots if it has something on the watch')
    return info['pebble']['displayName'], info['version'], info['pebble']['uuid'], shots, about


def build(names, out):
    for test in sorted((ROOT / 'tests').glob('*.test.js')):
        run('node', str(test))
    out.mkdir(parents=True, exist_ok=True)
    for name in names:
        title, version = details(name)[:2]
        package(name, out / f'{name}.pbw')
        print(f'{title} {version}: built')


def upload(name, pbw):
    """The store tool's own command for one: replacing screenshots needs some."""
    title, version, _, shots, about = details(name)
    category = json.loads((FOLDERS[name] / 'package.json').read_text()).get('category')
    return ['pebble', 'publish', '--pbw', str(pbw.resolve()), '--non-interactive', '--is-published', '--no-gif-all-platforms',
            '--name', title, '--version', version, '--description', about, '--source', SOURCE,
            '--release-notes', f'{SOURCE}/releases/tag/{name}-{version}', *(['--category', category] if category else []),
            *(['--replace-screenshots', '--screenshots', *map(str, shots)] if shots else [])]


def publish(name, pbw, first=False):
    title, version, uuid, shots, about = details(name)
    tag, (live, _) = f'{name}-{version}', listed(uuid)
    if live == version:
        sys.exit(f'{title} {version} is on the store already, without its tag {tag}')
    if not live and not first:
        print(f'{title} has no listing yet: publish the first release by hand (release.py first {name})')
        return
    # From a folder of its own: the store tool wants a project, and takes nothing else from this one.
    with tempfile.TemporaryDirectory() as temp:
        for needed in ('package.json', 'wscript'):
            shutil.copy(FOLDERS[name] / needed, temp)
        (Path(temp) / 'src').mkdir()
        run(*upload(name, pbw), cwd=temp)
    if live:  # publishing only writes a new listing's name and description
        run('pebble', 'app-update', '--uuid', uuid, '--name', title, '--description', about, '--source', SOURCE, env=token())
    now, address = listed(uuid)
    if now != version:
        sys.exit(f'{title} {version} was sent, but the store does not list it')
    run('gh', 'release', 'create', tag, str(pbw), *map(str, shots), '--target', run('git', 'rev-parse', 'HEAD').strip(),
        '--title', f'{title} {version}', '--notes', f'On the Pebble store: {address}')
    print(f'{title} {version} is live: {address}')


def main(command, argument):
    if command == 'build':
        build(FOLDERS, Path(argument))
    elif command == 'publish':
        tags = run('git', 'ls-remote', '--tags', 'origin')
        new = [n for n in FOLDERS if f'refs/tags/{n}-{details(n)[1]}\n' not in tags]
        print('New versions:', ', '.join(new) or 'none')
        failed = []
        for name in new:  # one that fails doesn't hold the others up
            try:
                publish(name, Path(argument) / f'{name}.pbw')
            except (SystemExit, Exception) as e:
                failed.append(name)
                print(f'::error::{name}: {e!r}' if isinstance(e, Exception) else f'::error::{e}')
        sys.exit(1 if failed else 0)
    elif command == 'first' and argument in FOLDERS:
        if run('git', 'status', '--porcelain'):
            sys.exit('commit first')
        with tempfile.TemporaryDirectory() as temp:
            build([argument], Path(temp))
            publish(argument, Path(temp) / f'{argument}.pbw', first=True)
    else:
        sys.exit(__doc__)


if __name__ == '__main__':
    main(*(sys.argv + ['', ''])[1:3])
