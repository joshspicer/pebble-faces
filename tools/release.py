"""Publishes faces and plugins to the Pebble store. .github/workflows/publish.yml runs it for every one whose version is new; a plugin's
name is plugin-<its folder>:

    release.py build <folder>       runs the tests and builds every one into <folder>, a .pbw each
    release.py publish <folder>     uploads those on the store whose version has no tag yet, and tags each <name>-<version>

A workflow may add releases to a listing, but not make one or change its text. Those are by hand, signed in (`pebble login`):

    release.py first <name>         builds and publishes one that isn't on the store, from a clean checkout of main
    release.py text <name>          gives its listing the name in its package.json and its description.txt

A release is the version in its package.json and its screenshots/gabbro_*.png. A plugin with nothing on the watch has no screenshots.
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
# Built and tested by CI, but never uploaded to the Pebble appstore.
HOLD = {'plugin-launches', 'plugin-calendar'}
SOURCE = 'https://github.com/joshspicer/pebble-faces'
HOST = 'https://appstore-api.repebble.com'
STORE = HOST + '/api/v1/apps/uuid/'


def run(*command, cwd=ROOT):
    done = subprocess.run(command, cwd=cwd, capture_output=True, text=True, stdin=subprocess.DEVNULL)
    if done.returncode:
        sys.exit(f'{" ".join(command[:3])} failed:\n{(done.stdout + done.stderr)[-1500:]}')
    return done.stdout


def listed(uuid):
    """The listing as the store has it, or None."""
    body, _, status = run('curl', '-s', '-w', '\n%{http_code}', STORE + uuid).rpartition('\n')
    if status == '404':
        return None
    if status != '200':
        sys.exit(f'the store answered {status}')
    found = json.loads(body)['data']
    return (found[0] if found else None) if isinstance(found, list) else found


def trusted():
    """In a workflow, what the store lists for the sign-in pebble publish uses: ours, and how many that aren't; None anywhere else."""
    url, bearer = os.getenv('ACTIONS_ID_TOKEN_REQUEST_URL'), os.getenv('ACTIONS_ID_TOKEN_REQUEST_TOKEN')
    if not url:
        return None
    ask = lambda address, key: json.loads(run('curl', '-fsS', '-H', f'Authorization: Bearer {key}', address))
    apps = ask(HOST + '/api/v1/developer/me', ask(f'{url}&audience={HOST}', bearer)['value'])['app_lookup']['by_app_uuid']
    known = {uuid.lower() for uuid in apps}
    ours = [n for n in FOLDERS if details(n)[2].lower() in known]
    return ours, len(known) - len(ours)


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


def upload(name, pbw, first=False):
    """The store tool's own command for one: only a new listing takes text, and replacing screenshots needs some."""
    title, version, _, shots, about = details(name)
    return ['pebble', 'publish', '--pbw', str(pbw.resolve()), '--non-interactive', '--is-published', '--no-gif-all-platforms',
            '--version', version, *(['--name', title, '--description', about, '--source', SOURCE] if first else []), '--release-notes', f'{SOURCE}/releases/tag/{name}-{version}', *(['--replace-screenshots', '--screenshots', *map(str, shots)] if shots else [])]


def publish(name, pbw, first=False):
    if name in HOLD:
        print(f'{name}: held from store (tools/release.py HOLD)')
        return
    title, version, uuid, shots, about = details(name)
    tag, live = f'{name}-{version}', listed(uuid)
    if live and live['latest_release']['version'] == version:
        sys.exit(f'{title} {version} is on the store already, without its tag {tag}')
    if not live and not first:
        print(f'{title} has no listing yet: publish the first release by hand (release.py first {name})')
        return
    # From a folder of its own: the store tool wants a project, and takes nothing else from this one.
    with tempfile.TemporaryDirectory() as temp:
        for needed in ('package.json', 'wscript'):
            shutil.copy(FOLDERS[name] / needed, temp)
        (Path(temp) / 'src').mkdir()
        run(*upload(name, pbw, first=not live), cwd=temp)
    now = listed(uuid)
    if not now or now['latest_release']['version'] != version:
        sys.exit(f'{title} {version} was sent, but the store does not list it')
    address = now['links']['share']
    run('gh', 'release', 'create', tag, str(pbw), *map(str, shots), '--target', run('git', 'rev-parse', 'HEAD').strip(),
        '--title', f'{title} {version}', '--notes', f'On the Pebble store: {address}')
    print(f'{title} {version} is live: {address}')
    if (now['title'], now['description'].strip()) != (title, about):
        print(f'::warning::{title}: its listing has other text than the repo. By hand: release.py text {name}')


def text(name):
    title, _, uuid, _, about = details(name)
    run('pebble', 'app-update', '--uuid', uuid, '--name', title, '--description', about, '--source', SOURCE)
    print(f'{title}: its listing has the text of the repo')


def main(command, argument):
    if command == 'build':
        build(FOLDERS, Path(argument))
    elif command == 'publish':
        tags = run('git', 'ls-remote', '--tags', 'origin')
        new = [n for n in FOLDERS if n not in HOLD and f'refs/tags/{n}-{details(n)[1]}\n' not in tags]
        print('New versions:', ', '.join(new) or 'none')
        failed = []
        try:
            if found := trusted():
                print(f'The store lets this workflow in, and lists {", ".join(found[0]) or "none"}, and {found[1]} not in this repo')
        except (SystemExit, Exception) as e:
            print(f'::warning::the store did not let this workflow in: {e!r}')
        for name in new:  # one that fails doesn't hold the others up
            try:
                publish(name, Path(argument) / f'{name}.pbw')
            except (SystemExit, Exception) as e:
                failed.append(name)
                print(f'::error::{name}: {e!r}' if isinstance(e, Exception) else f'::error::{e}')
        sys.exit(1 if failed else 0)
    elif command == 'first' and argument in FOLDERS:
        if argument in HOLD:
            sys.exit(f'{argument} is in HOLD (tools/release.py): remove it there before publishing')
        if run('git', 'status', '--porcelain'):
            sys.exit('commit first')
        with tempfile.TemporaryDirectory() as temp:
            build([argument], Path(temp))
            publish(argument, Path(temp) / f'{argument}.pbw', first=True)
    elif command == 'text' and argument in FOLDERS:
        text(argument)
    else:
        sys.exit(__doc__)


if __name__ == '__main__':
    main(*(sys.argv + ['', ''])[1:3])
