"""Checks a face's Italian against sources that don't share theirs: python3 tools/italian.py <face>. Slow on purpose.

A scene's line is made by rule (tools/scenes.py), so what can be wrong is its parts: the noun with its article ("gli
spaghetti"), or run into its preposition ("agli spaghetti", "sul tavolo"). Each must turn up, as those exact words, in both
Italian Wikipedia and Google Books' Italian corpus, and the noun's gender must be Wiktionary's. The fixed words, accanto a,
davanti a, dietro, sotto and tra, take those as they are. Writes what it found to faces/<face>/italian.txt, which
tools/scenes.py reads: a line that isn't confirmed there isn't packed.
"""
import json
import subprocess
import sys
import time
from urllib.parse import quote

import scenes

FIXED = ('accanto', 'davanti', 'dietro', 'sotto', 'sopra', 'tra')
GENDERS = {'il': 'masculine', 'lo': 'masculine', 'la': 'feminine'}


def part(words):
    where, what = words
    return what if where in FIXED else where + ('' if where.endswith('’') else ' ') + what


def record(path):
    """{ part: (wikipedia pages, books' share) } and { noun: gender }, as last found."""
    parts, nouns = {}, {}
    for line in path.read_text(encoding='utf-8').splitlines() if path.exists() else []:
        if line and line[0] != '#':
            name, *found = line.split('\t')
            if len(found) == 2:
                parts[name] = int(found[0]), float(found[1])
            else:
                nouns[name] = found[0]
    return parts, nouns


def get(url):
    for wait in (0, 8, 16, 32):
        time.sleep(wait)
        answer = subprocess.run(['curl', '-s', '-m', '25', '-A', 'italian-line-check/1.0', url], capture_output=True, text=True).stdout
        try:
            found = json.loads(answer)
        except ValueError:
            continue
        if 'error' not in found or found['error'].get('code') == 'missingtitle': # any other is that it's busy
            return found
    sys.exit('no answer from ' + url.split('/')[2])


if __name__ == '__main__':
    folder, pictures, spots, _ = scenes.load(sys.argv[1], checked=False)
    path = folder / 'italian.txt'
    parts, nouns = record(path)
    wanted, things = sorted({part(p['words']) for p in spots.values()}), sorted({pictures[p['id']]['noun'] for p in spots.values()})
    for name in wanted:
        if name in parts:
            continue
        text = quote(name.replace('’', "'"))
        pages = get(f'https://it.wikipedia.org/w/api.php?action=query&list=search&format=json&srlimit=1&srinfo=totalhits&srsearch=%22{text}%22')
        books = get(f'https://books.google.com/ngrams/json?year_start=1980&year_end=2019&corpus=it-2019&smoothing=0&content={text}')
        parts[name] = pages['query']['searchinfo']['totalhits'], max([max(b['timeseries']) for b in books] or [0])
        time.sleep(1.5)
    for noun in things:
        if noun in nouns:
            continue
        word = noun.split('’')[-1].split(' ')[-1]
        found = get('https://en.wiktionary.org/w/api.php?action=query&prop=categories&cllimit=500&format=json&titles=' + quote(word))
        kinds = ' '.join(c['title'] for page in found['query']['pages'].values() for c in page.get('categories', []) if ':Italian ' in c['title'])
        nouns[noun] = ' '.join(k for k in ('masculine', 'feminine', 'plural', 'by sense', 'multiple genders') if k in kinds) or 'not there'
        time.sleep(1)
    path.write_text('# What tools/italian.py found: each part of a line, the pages of Italian Wikipedia that have it and its most in a year of\n'
                    '# Google Books\' Italian corpus; then each noun, and what Wiktionary says it is.\n' +
                    ''.join(f'{n}\t{parts[n][0]}\t{parts[n][1]:.2g}\n' for n in wanted) + ''.join(f'{n}\t{nouns[n]}\n' for n in things), encoding='utf-8')
    for name in wanted:
        if not all(parts[name]):
            print('not confirmed:', name, *parts[name])
    for noun in things:
        article = noun.split(' ')[0] if '’' not in noun else ''
        if nouns[noun] == 'not there' or (article in GENDERS and not any(k in nouns[noun] for k in (GENDERS[article], 'by sense', 'multiple'))):
            print('look at:', noun, '-', nouns[noun])
    print(len(wanted), 'parts,', len(things), 'nouns')
