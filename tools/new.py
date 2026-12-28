"""Starts a face's folder: python tools/new.py <folder> "<Name>" [report|events|sun|weather|chart|cards|settings|<domain>]...

The words after the name are what it needs: they set its permissions, and one with none has no phone side. A folder that's there keeps its files; only
package.json's needs and its fonts (fonts.txt) are brought up to date.
"""
import json
import sys
import uuid
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
KEYS = ['REFRESH', 'EVENTS', 'SUN', 'REPORT', 'DATA', 'OPTIONS', 'LARGE']
folder, name, needs = ROOT / 'faces' / sys.argv[1], sys.argv[2], sys.argv[3:]
(folder / 'src/c').mkdir(parents=True, exist_ok=True)
links = [('wscript', '../../wscript'), ('src/c/core', '../../../../core/c')]
if needs:
    (folder / 'src/pkjs').mkdir(exist_ok=True)
    links.append(('src/pkjs/core', '../../../../core/js'))
for link, to in links:
    if not (folder / link).is_symlink():
        (folder / link).symlink_to(to)

package = folder / 'package.json'
old = json.loads(package.read_text()) if package.exists() else {}
domains = [n for n in needs if '.' in n]
if 'report' in needs:
    domains.append('aviationweather.gov')
if {'sun', 'weather'} & set(needs):
    domains.append('api.open-meteo.com')
if 'chart' in needs:
    domains += ['tiles.openfreemap.org', 's3.amazonaws.com', 'services6.arcgis.com']
place = bool({'report', 'sun', 'weather', 'chart'} & set(needs))
permissions = []
if place:
    permissions.append({'name': 'Location', 'required': False, 'reason': 'To find ' + ' and '.join(
        (['where you are on the chart'] if 'chart' in needs else []) + (['the nearest airport'] if 'report' in needs else []) + (['the sun and the weather where you are'] if 'weather' in needs
         else ['when the sun rises and sets where you are'] if 'sun' in needs else []))})
if domains:
    permissions.append({'name': 'Internet', 'required': True, 'parameters': {'domains': domains},
                        'reason': 'To get what the face shows'})
if 'events' in needs:
    permissions.append({'name': 'Calendar', 'required': False, 'reason': 'To show your events'})
if 'cards' in needs:
    plugin = json.loads((ROOT / 'plugins/anki/package.json').read_text())['pebble']['uuid']
    permissions.append({'name': 'ReadCards', 'plugin': plugin, 'required': True, 'reason': 'To show your cards, and how many are due. They come from the plugin Card Review, which it needs'})
fonts = folder / 'fonts.txt'
media = [{'type': 'raw', 'name': n, 'file': n + '.bin'} for n in
         ([line.split()[0] for line in fonts.read_text().splitlines()] if fonts.exists() else [])]
for extra in sorted((folder / 'resources').glob('*.bin')) if (folder / 'resources').exists() else []:
    if extra.stem not in [m['name'] for m in media]:
        media.append({'type': 'raw', 'name': extra.stem, 'file': extra.name})
package.write_text(json.dumps({
    'name': 'pebble-face-' + sys.argv[1], 'author': 'Josh Spicer', 'version': old.get('version', '1.0.0'),
    'keywords': ['pebble-app'], 'private': True, 'dependencies': {},
    'pebble': {
        'displayName': name, 'uuid': old.get('pebble', {}).get('uuid', str(uuid.uuid4())), 'sdkVersion': '3',
        'enableMultiJS': True, 'targetPlatforms': ['gabbro'], 'watchapp': {'watchface': True},
        'capabilities': (['location'] if place else []) + (['configurable'] if 'settings' in needs else []),
        'messageKeys': KEYS, 'resources': {'media': media}, 'usesPermissions': permissions}}, indent=2) + '\n')
print(folder.name, json.loads(package.read_text())['pebble']['uuid'])
