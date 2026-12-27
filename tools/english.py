"""Checks a face's English against sources that don't share theirs: python3 tools/english.py <face>. Slow on purpose.

Each noun must be what Wiktionary says the Italian one means. Where the small word depends on the noun ("on the train", "at the
movies", "in goal"), the whole phrase must turn up in both English Wikipedia and Google Books' American corpus; after one that goes
with anything ("behind the door"), only the noun does. Writes what it found to faces/<face>/english.txt, which tools/scenes.py
reads: a line that isn't confirmed there isn't packed.
"""
import re
import sys
import time
from urllib.parse import quote

import italian
import scenes

FIXED = ('next to', 'in front of', 'behind', 'under', 'above', 'among', 'between')


def part(words):
    return words[1] if words[0] in FIXED else ' '.join(words)


def wanted(spots):
    return sorted({part(p['english']) for p in spots.values()})


def nouns(pictures):
    return sorted({f'{p["noun"]} = {p["english"]}' for p in pictures.values() if p['noun']})


def meanings(word):
    """What Wiktionary says an Italian word means, as it's written there; a plural's is its singular's."""
    page = italian.get('https://en.wiktionary.org/w/api.php?action=parse&prop=wikitext&format=json&formatversion=2&page=' + quote(word))
    text = page.get('parse', {}).get('wikitext', '')
    section = re.search(r'^==Italian==$(.*?)(?=^==[^=]|\Z)', text, re.M | re.S)
    lines = re.findall(r'^# *(.+)$', section[1], re.M) if section else []
    out = '; '.join(re.sub(r"\{\{[^{}|]*\|[^{}]*\}\}|[\[\]']", lambda m: m[0] if m[0][0] == '{' else '', line) for line in lines)
    one = re.search(r'\{\{(?:plural of|noun plural of)\|it\|([^|}]+)', out)
    return out + ('; ' + meanings(one[1]) if one and one[1] != word else '')


if __name__ == '__main__':
    folder, pictures, spots, _ = scenes.load(sys.argv[1], checked=False)
    path = folder / 'english.txt'
    parts, found = italian.record(path)
    phrases, things = wanted(spots), nouns(pictures)

    def save():
        path.write_text('# What tools/english.py found: each phrase, the pages of English Wikipedia that have it and its most in a year of Google\n'
                        '# Books\' American corpus; then each noun and its English, and whether Wiktionary gives it. One it puts another way has\n'
                        '# what it says instead, entered by hand after a look.\n' +
                        ''.join(f'{n}\t{parts[n][0]}\t{parts[n][1]:.2g}\n' for n in phrases if n in parts) +
                        ''.join(f'{t}\t{found[t]}\n' for t in things if t in found), encoding='utf-8')

    for name in phrases:
        if name in parts:
            continue
        pages = italian.get(f'https://en.wikipedia.org/w/api.php?action=query&list=search&format=json&srlimit=1&srinfo=totalhits&srsearch=%22{quote(name)}%22')
        books = italian.get(f'https://books.google.com/ngrams/json?year_start=1980&year_end=2019&corpus=en-US-2019&smoothing=0&content={quote(name.replace("-", " - "))}')
        parts[name] = pages['query']['searchinfo']['totalhits'], max([max(b['timeseries']) for b in books] or [0])
        save()
        time.sleep(1.5)
    look = []
    for thing in things:
        if thing in found:
            continue
        noun, english = thing.split(' = ')
        word, meant = noun.split('’')[-1].split(' ')[-1], english.removeprefix('the ')
        said = meanings(word)
        if re.search(rf'\b{re.escape(meant)}', said, re.I):
            found[thing] = 'the same'
            save()
        else:
            look.append(f'{thing}: {said[:300]}')
        time.sleep(1)
    for name in phrases:
        if not all(parts[name]):
            print('not confirmed:', name, *parts[name])
    for line in look:
        print('look at:', line)
    print(len(phrases), 'phrases,', len(things), 'nouns')
