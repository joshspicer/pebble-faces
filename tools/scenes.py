"""Packs a face's scenes: python3 tools/scenes.py <face>. Add a prop or a deck entry, run it, and the face has it.

faces/<face>/props.txt, a picture each, its shapes in px, y up from the floor and x from its middle:
    cat <pose>                         the cat, in a pose; `tail`, `head`, `ear`, `eye` or `paw` before a shape says what it is, so it
                                       can move: the first head is the one the rest turn with, a paw's only there raised; its scarves
    prop <id> = <article and noun> / <the same in English> : <tags>
      box x0 y0 x1 y1 <colour>         panel is one with an edge: ... <colour> <edge colour>
      poly x y x y ... <colour>
      oval x y rx ry degrees <colour>
      line <width> x y x y ... <colour>
      spins <shape>                    a propeller, as wide as it's long as it turns: the cat's never in front of it
      front                            the shapes after it are in front of a cat that's in it
      at <place> x y size [open] [far] <poses> [= the words, if they aren't the place and the noun] [/ the same in English];
                                       open is in plain sight, so the cat's never said to be hiding there; far is meant to be
                                       small, as in a plane
A place is su, sotto, in, da, a, tra, accanto, davanti, dietro or sopra: the Italian is made from it and the article, "sul
tavolo", "accanto alla pianta", and the English, "next to the plant". Words of its own need English of their own. A cat that's dietro is drawn before the prop, one that's in it between its back and front.
A place where the prop covers the cat's eyes, or the cat's too small to make out, isn't packed (unseen), nor one with the cat in front of a propeller (struck).

faces/<face>/decks.txt says which go with what. Writes resources/PICTURES.bin (core/c/pictures.c), PLACES.bin and
ALONE.bin (the face's scene.c), and src/pkjs/scenes.js, where a scene is three characters: its place in base 36, then its pose and verb.
"""
import json
import math
import re
import struct
import sys
from pathlib import Path

COLORS = dict(wood='AA5500', dark='550000', red='AA0000', rose='FF5555', cream='FFFFAA', paper='FFFFAA', white='FFFFFF', black='000000',
              grey='AAAAAA', dgrey='555555', sky='AAFFFF', blue='55AAFF', sea='00AAFF', navy='0000AA', green='00AA00', dgreen='005500',
              mint='AAFFAA', yellow='FFFF00', amber='FFAA00', orange='FF5500', pink='FFAAAA', purple='AA55AA')
PARTS = dict(head=0x04, tail=0x10, eye=0x20, ear=0x40, paw=0x50)  # core/c/pictures.c
POSES = ['sit', 'loaf', 'sleep']
VERBS = ['è', 'aspetta', 'si nasconde', 'si riposa', 'dorme']
WITH = {'su': 'su', 'in': 'ne', 'a': 'a', 'da': 'da'}
ENDS = {'il': 'l', 'lo': 'llo', 'la': 'lla', 'l’': 'll’', 'i': 'i', 'gli': 'gli', 'le': 'lle'}
ENGLISH = {'su': 'on', 'in': 'in', 'a': 'at', 'da': 'at', 'sotto': 'under', 'sopra': 'above', 'dietro': 'behind', 'tra': 'among',
           'accanto': 'next to', 'davanti': 'in front of'}
WHERE, WHAT = 15, 27  # bytes of a line's two parts, at most (scene.h)
LEAST = 50  # hundredths, a cat that isn't far
BASE36 = '0123456789abcdefghijklmnopqrstuvwxyz'


def color(name):
    r, g, b = (int(COLORS[name][i:i + 2], 16) // 85 for i in (0, 2, 4))
    return 0xC0 | r << 4 | g << 2 | b


def joined(preposition, article):
    """su + il: sul; in + gli: negli; a + l’: all’."""
    return WITH[preposition] + ENDS[article]


def words(place, noun):
    article, rest = re.match(r'(l’|\S+ )(.*)', noun).groups()
    article = article.strip()
    if place in WITH:
        return joined(place, article), rest
    if place in ('accanto', 'davanti'):
        end = joined('a', article)
        return place, end + ('' if end.endswith('’') else ' ') + rest
    return place, noun  # sotto, sopra, dietro, tra


def translated(place, noun, own, english_own):
    """The line in English, "in front of" and "the door": None if there's none to say it with."""
    if english_own:
        return next((p, english_own[len(p) + 1:]) for p in sorted((*ENGLISH.values(), 'between'), key=len, reverse=True) if english_own.startswith(p + ' '))
    return (ENGLISH[place], noun) if noun and not own else None


def verbs(place, pose, hidden):
    if pose == 'sleep':
        return ['dorme']
    out = ['è', 'aspetta']
    if hidden and (place in ('dietro', 'in') or (place == 'sotto' and pose == 'loaf')):
        out.append('si nasconde')
    if pose == 'loaf':
        out.append('si riposa')
    return out


def shape(tokens, front):
    part, kinds = 8 if front else 0, dict(box=0, poly=1, oval=2, line=3)
    if tokens[0] in PARTS:
        part |= PARTS[tokens.pop(0)]
    if tokens[0] == 'panel':
        x0, y0, x1, y1 = map(float, tokens[1:5])
        return (shape(['box', *tokens[1:5], tokens[6]], front) +
                shape(['box', *map(str, (x0 + 2, y0 + 2, x1 - 2, y1 - 2)), tokens[5]], front))
    numbers = [round(float(n) * 16) for n in tokens[1:-1]]
    assert len(numbers) <= 48 and (tokens[0] != 'line' or len(numbers) % 2), tokens
    return struct.pack('<BBB', kinds[tokens[0]] | part, color(tokens[-1]), len(numbers)) + struct.pack(f'<{len(numbers)}h', *numbers)


def reach(tokens):
    """A shape's box: x0, y0, x1, y1."""
    if tokens[0] in PARTS:
        tokens = tokens[1:]
    n = [float(t) for t in tokens[1:] if re.match(r'-?[\d.]+$', t)]
    if tokens[0] == 'oval':
        r = max(n[2], n[3]) if n[4] else None
        return n[0] - (r or n[2]), n[1] - (r or n[3]), n[0] + (r or n[2]), n[1] + (r or n[3])
    pad = n.pop(0) / 2 if tokens[0] == 'line' else 0
    return min(n[::2]) - pad, min(n[1::2]) - pad, max(n[::2]) + pad, max(n[1::2]) + pad


def covers(tokens, x, y):
    """Whether a shape has a point in it."""
    n = [float(t) for t in tokens[1:] if re.match(r'-?[\d.]+$', t)]
    if tokens[0] in ('box', 'panel'):
        return n[0] <= x <= n[2] and n[1] <= y <= n[3]
    if tokens[0] == 'oval':
        a, dx, dy = math.radians(n[4]), x - n[0], y - n[1]
        return ((dx * math.cos(a) + dy * math.sin(a)) / n[2]) ** 2 + ((dy * math.cos(a) - dx * math.sin(a)) / n[3]) ** 2 <= 1
    width = n.pop(0) if tokens[0] == 'line' else None
    points = list(zip(n[::2], n[1::2]))
    if width is None:
        return sum((y0 > y) != (y1 > y) and x < x0 + (y - y0) * (x1 - x0) / (y1 - y0)
                   for (x0, y0), (x1, y1) in zip(points, points[1:] + points[:1])) % 2 == 1
    for (x0, y0), (x1, y1) in zip(points, points[1:]):
        long = (x1 - x0) ** 2 + (y1 - y0) ** 2
        along = max(0, min(1, ((x - x0) * (x1 - x0) + (y - y0) * (y1 - y0)) / long)) if long else 0
        if math.hypot(x - x0 - along * (x1 - x0), y - y0 - along * (y1 - y0)) <= width / 2:
            return True
    return False


def unseen(pictures, spots):
    """The places where the cat can't be made out: its eyes, all that's yellow on it, are behind the prop, or it's too small."""
    out = []
    for key, p in spots.items():
        if p['size'] < LEAST and not p['far']:
            out.append(f'{key}: the cat is {p["size"]}, under {LEAST}')
        over = [s for s, front in pictures[p['id']]['shapes'] if p['where'] == 'dietro' or (front and p['where'] == 'in')]
        for pose in p['poses']:
            eyes = []
            for s, _ in pictures[pose]['shapes']:
                s = s[1:] if s[0] in PARTS else s
                if s[-1] == 'yellow':
                    n = [float(t) for t in s[1:-1]]
                    eyes += [(n[0] + dx, n[1] + dy) for dx in (-1.5, 0, 1.5) for dy in (-1.5, 0, 1.5)] if s[0] == 'oval' else list(zip(n[1::2], n[2::2]))
            hidden = sum(any(covers(s, p['x'] + x * p['size'] / 100, p['y'] + y * p['size'] / 100) for s in over) for x, y in eyes)
            if hidden:
                out.append(f'{key}.{pose}: {100 * hidden // len(eyes)}% of its eyes are covered')
    return out


def struck(pictures, spots):
    """The places where some of the cat, its tail and all, is in front of a propeller."""
    out = []
    for key, p in spots.items():
        if p['where'] in ('dietro', 'in'):
            continue
        for x0, y0, x1, y1 in pictures[p['id']]['spins']:
            x, y, r = (x0 + x1) / 2, (y0 + y1) / 2, max(x1 - x0, y1 - y0) / 2
            for pose in p['poses']:
                a, b, c, d = (v * p['size'] / 100 for v in pictures[pose]['box'])
                near = max(p['x'] + a, min(x, p['x'] + c)), max(p['y'] + b, min(y, p['y'] + d))
                if math.hypot(near[0] - x, near[1] - y) < r:
                    out.append(f'{key}.{pose}')
    return out


def read(text):
    """Every picture: { id: { noun, tags, data, shapes, box, places } }, the cat's poses first."""
    out, now, front = {}, None, False
    for line in text.splitlines():
        line = line.split('#')[0].rstrip()
        if not line:
            continue
        tokens = line.split()
        if tokens[0] in ('cat', 'prop'):
            head = re.match(r'prop (\S+) = (.+?)(?: / (.+?))? : (.+)', line)
            key = head[1] if head else tokens[1]
            assert key not in out, key
            now, front = dict(noun=head and head[2], english=head and head[3], tags=head[4].split() if head else [], data=b'', shapes=[], box=None, spins=[], places=[]), False
            out[key] = now
        elif tokens[0] == 'front':
            front = True
        elif tokens[0] == 'at':
            line, _, english_own = line.partition(' / ')
            place, own = line.split('=') if '=' in line else (line, None)
            _, where, x, y, size, *poses = place.split()
            hidden = 'open' not in poses
            far = 'far' in poses
            poses = [p for p in poses if p not in ('open', 'far')]
            now['places'].append(dict(where=where, x=float(x), y=float(y), size=int(size), poses=poses, hidden=hidden, far=far,
                                      words=tuple(own.strip().replace('’', '’ ').split(' ', 1)) if own else words(where, now['noun']),
                                      english=translated(where, now['english'], own, english_own.strip())))
        else:
            spins = tokens[0] == 'spins'
            tokens = tokens[spins:]
            box = reach(tokens)
            now['spins'] += [box] * spins
            old = now['box'] or box
            now['box'] = (min(old[0], box[0]), min(old[1], box[1]), max(old[2], box[2]), max(old[3], box[3]))
            now['shapes'].append((list(tokens), front))
            now['data'] += shape(tokens, front)
    return out


def pack(items):
    starts, at = [], 2 + 2 * (len(items) + 1)
    for item in items:
        starts.append(at)
        at += len(item)
    return struct.pack(f'<{len(items) + 2}H', len(items), *starts, at) + b''.join(items)


def places(pictures):
    """Every place the cat can be, with the prop shifted so the two sit in the middle of the face."""
    out, ids = {}, list(pictures)
    for key, prop in pictures.items():
        for p in prop['places']:
            shift = 0
            if p['where'] == 'accanto':
                cat = (p['x'] - 29 * p['size'] / 100, p['x'] + 15 * p['size'] / 100)
                shift = -(min(prop['box'][0], cat[0]) + max(prop['box'][2], cat[1])) / 2
            out[f'{key}.{p["where"]}' if f'{key}.{p["where"]}' not in out else f'{key}.{p["where"]}2'] = dict(p, prop=ids.index(key), shift=round(shift), id=key)
    return out


def scenes(place, key, n):
    """Its scenes, by pose and verb: { (pose, verb): 'abc' }."""
    return {(pose, verb): BASE36[n // 36] + BASE36[n % 36] + BASE36[POSES.index(pose) * len(VERBS) + VERBS.index(verb)]
            for pose in place['poses'] for verb in verbs(place['where'], pose, place['hidden'])}


def decks(text, spots, pictures):
    out, raw = {}, {}
    for line in text.splitlines():
        line = line.split('#', 1)[0] if line.startswith('#') else line
        if ':' in line:
            name, entries = line.split(':', 1)
            raw[name.strip()] = entries.split()

    def cards(name):
        picked, waiting = [], name.endswith('.poco')
        for entry in raw[name]:
            if entry[0] == '+':
                picked += cards(entry[1:])
                continue
            keys = [k for k, p in pictures.items() if entry[1:] in p['tags']] if entry[0] == '#' else [entry.lstrip('-').split('.')[0]]
            want = entry.lstrip('-').split('.')[1:] if entry[0] != '#' else []
            found = []
            for n, (key, place) in enumerate(spots.items()):
                if place['id'] not in keys or (want and place['where'] != want[0]):
                    continue
                for (pose, verb), code in scenes(place, key, n).items():
                    if (len(want) < 2 or pose == want[1]) and (verb == 'aspetta') == (waiting and pose != 'sleep'):
                        found.append(code)
            assert found, f'{name}: nothing for {entry}'
            picked = [c for c in picked if c not in found] if entry[0] == '-' else picked + [c for c in found if c not in picked]
        return picked

    for name in raw:
        out[name] = cards(name)
    return out


def load(face, checked=True):
    folder = Path(__file__).resolve().parent.parent / 'faces' / face
    pictures = read((folder / 'props.txt').read_text(encoding='utf-8'))
    spots = places(pictures)
    if checked:
        silent = [k for k, s in spots.items() if not s['english']]
        if silent:
            sys.exit('no English: ' + ', '.join(silent))
        long = [k for k, s in spots.items() for where, what in (s['words'], s['english']) if len(where.encode()) > WHERE or len(what.encode()) > WHAT]
        if long:
            sys.exit('too long for the watch: ' + ', '.join(long))
        if unseen(pictures, spots):
            sys.exit('the cat can’t be made out:\n' + '\n'.join(unseen(pictures, spots)))
        if struck(pictures, spots):
            sys.exit('the cat’s in front of a propeller: ' + ', '.join(struck(pictures, spots)))
        import english
        import italian
        parts, _ = italian.record(folder / 'italian.txt')
        missing = [p for p in sorted({italian.part(s['words']) for s in spots.values()}) if not all(parts.get(p, (0, 0)))]
        if missing:
            sys.exit('not confirmed (run tools/italian.py, or leave them out): ' + ', '.join(missing))
        parts, nouns = italian.record(folder / 'english.txt')
        missing = [p for p in english.wanted(spots) if not all(parts.get(p, (0, 0)))] + [n for n in english.nouns(pictures) if n not in nouns]
        if missing:
            sys.exit('not confirmed (run tools/english.py, or put them another way): ' + ', '.join(missing))
    return folder, pictures, spots, decks((folder / 'decks.txt').read_text(encoding='utf-8'), spots, pictures)


if __name__ == '__main__':
    folder, pictures, spots, dealt = load(sys.argv[1])
    ORDER = {'dietro': 0, 'in': 1}
    packed = pack([p['data'] for p in pictures.values()])
    where = pack([struct.pack('<BbBbbB', p['prop'], p['shift'], ORDER.get(p['where'], 2), round(p['x']) + p['shift'], round(p['y']), p['size']) +
                  '\0'.join(p['words'] + p['english']).encode() + b'\0' for p in spots.values()])
    (folder / 'resources').mkdir(exist_ok=True)
    (folder / 'resources/PICTURES.bin').write_bytes(packed)
    (folder / 'resources/PLACES.bin').write_bytes(where)
    # What the watch wanders through by itself, when it hasn't heard from the phone for long: a place, a pose and a verb each.
    alone = [(int(c[:2], 36), *divmod(int(c[2], 36), len(VERBS))) for c in dealt['casa']]
    (folder / 'resources/ALONE.bin').write_bytes(b''.join(map(bytes, alone)))
    outdoors = [i for i, p in enumerate(spots.values()) if {'fuori', 'neve', 'pioggia', 'spiaggia'} & set(pictures[p['id']]['tags'])
                or p['id'] in ('aereo', 'ala', 'binario', 'treno', 'pallone', 'rete', 'piscina', 'cielo', 'nuvole', 'mongolfiera', 'razzo', 'torre', 'dinosauro')]
    (folder / 'src/pkjs/scenes.js').write_text(
        '// Il gatto\'s scenes, by deck, and the places that are outdoors (tools/scenes.py, from props.txt and decks.txt).\n'
        'module.exports = {\n  decks: {\n' + ',\n'.join(f'    {json.dumps(n)}: {json.dumps(" ".join(c))}' for n, c in dealt.items()) +
        '\n  },\n  outdoors: ' + json.dumps(outdoors) + '\n};\n')
    every = {c for n, (k, p) in enumerate(spots.items()) for c in scenes(p, k, n).values()}
    used = {c for cards in dealt.values() for c in cards}
    print(len({p['id'] for p in spots.values()}), 'props,', len(spots), 'places,', len(every), 'scenes,', len(used), 'in decks;', len(packed), '+', len(where), 'bytes')
