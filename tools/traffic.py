"""Makes core/js/traffic.js: which runways have a right-hand traffic pattern, at every airport that reports its weather. Run it before a
release: python tools/traffic.py [YYYY-MM-DD, an edition other than the current one].

From the FAA's 28-day NASR subscription, APT_RWY_END.csv, RIGHT_HAND_TRAFFIC_PAT_FLAG (its zip is about 9 MB), and the stations
aviationweather.gov has. It prints what changed since the last time."""
import csv
import datetime
import gzip
import io
import json
import re
import subprocess
import sys
import zipfile
from pathlib import Path

OUT = Path(__file__).resolve().parent.parent / 'core/js/traffic.js'
FAA = 'https://nfdc.faa.gov/webContent/28DaySub/extra/%s_APT_CSV.zip'
STATIONS = 'https://aviationweather.gov/data/cache/stations.cache.json.gz'
EDITION, EVERY = datetime.date(2026, 12, 24), datetime.timedelta(28)


def get(url):
    return subprocess.run(['curl', '-fsSL', '-m', '120', url], check=True, capture_output=True).stdout


def table(text):
    return dict(re.findall(r'([A-Z0-9]{4}):([0-9LCR,]+)', text))


today = datetime.date.today()
edition = datetime.date.fromisoformat(sys.argv[1]) if sys.argv[1:] else EDITION + (today - EDITION) // EVERY * EVERY
files = zipfile.ZipFile(io.BytesIO(get(FAA % edition.strftime('%d_%b_%Y'))))
rows = lambda name: csv.DictReader(io.TextIOWrapper(files.open(name), encoding='latin-1'))
reports = {s['icaoId'] for s in json.loads(gzip.decompress(get(STATIONS))) if 'METAR' in (s['siteType'] or [])}
ids = {b['SITE_NO']: b['ICAO_ID'] or 'K' + b['ARPT_ID'] for b in rows('APT_BASE.csv')}
right = {}
for r in rows('APT_RWY_END.csv'):
    airport = ids[r['SITE_NO']]
    if airport in reports and r['RIGHT_HAND_TRAFFIC_PAT_FLAG'] == 'Y' and re.fullmatch(r'\d{1,2}[LCR]?', r['RWY_END_ID']):
        right.setdefault(airport, []).append(r['RWY_END_ID'])
right = {k: ','.join(sorted(v)) for k, v in sorted(right.items())}
assert len(right) > 500, 'that is not all of them'

was = table(OUT.read_text()) if OUT.exists() else {}
for k in sorted(set(was) | set(right)):
    if was and was.get(k) != right.get(k):
        print(k, was.get(k), '->', right.get(k))
lines, line = [], ''
for k, v in right.items():
    if len(line) > 130:
        lines, line = lines + [line], ''
    line += f'{k}:{v} '
OUT.write_text(f'''// Which way a runway's traffic pattern turns (tools/traffic.py; from the FAA's NASR subscription, edition {edition}).
// Left, unless the airport says otherwise (14 CFR 91.126(b)); these are the ones that do, of the airports that report.
var RIGHT = ' ' +
''' + ' +\n'.join(f"  '{x}'" for x in lines + [line]) + ''';
var AMERICAN = /^(K...|P[AFGHOP]..|TJ..|TI..)$/; // ICAO's letters for the places those rules are for

function split(runway) { var m = /^0*(\\d+)([LCR]?)$/.exec(runway); return m && { number: Number(m[1]), side: m[2] }; }

// 'RIGHT', 'LEFT', or '' if it isn't known: elsewhere, or for a runway the FAA has under the number next to it, as when it's renumbered.
function traffic(airport, runway) {
  var own = split(runway || ''), at = RIGHT.indexOf(' ' + airport + ':'), near = false;
  if (!own) return '';
  var right = at < 0 ? [] : RIGHT.substring(at + 6, RIGHT.indexOf(' ', at + 1)).split(',').map(split);
  if (right.some(function (r) { return r.number === own.number && r.side === own.side; })) return 'RIGHT';
  right.forEach(function (r) { var d = Math.abs(r.number - own.number); if (r.side === own.side && (d === 1 || d === 35)) near = true; });
  return near || !AMERICAN.test(airport) ? '' : 'LEFT';
}

module.exports = traffic;
''')
print(edition, len(right), 'airports,', OUT.stat().st_size, 'bytes')
