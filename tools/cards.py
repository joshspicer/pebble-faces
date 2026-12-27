"""Packs La lancetta's words: python3 tools/cards.py. faces/lancetta/cards.txt has a card a line: its two lines, `_` for the
blank, then the answer, the hint and the reason, bars between. Writes resources/CARDS.bin, the count, where each card
starts and where the last ends (16 bits each), then the text.

faces/lancetta/decks.txt says which words go with what's on; from it, src/pkjs/decks.js, each style's decks by the words' places in
its own list: the verbs of coniugazione.c, the cards, and the foods of mercato.c."""
import json
import re
import struct
from pathlib import Path

face = Path(__file__).resolve().parent.parent / 'faces' / 'lancetta'
cards = [line.encode() for line in (face / 'cards.txt').read_text(encoding='utf-8').splitlines()]
for card in cards:
    lines = card.decode().split('|')
    assert len(lines) == 5 and all(lines) and (lines[0] + lines[1]).count('_') == 1 and len(card) < 128, card.decode()
assert len(set(cards)) == len(cards), 'a card is there twice'
starts, at = [], 2 + 2 * (len(cards) + 1)
for card in cards:
    starts.append(at)
    at += len(card)
(face / 'resources').mkdir(exist_ok=True)
(face / 'resources' / 'CARDS.bin').write_bytes(struct.pack(f'<{len(cards) + 2}H', len(cards), *starts, at) + b''.join(cards))
print(len(cards), 'cards,', at, 'bytes')

source = face / 'src' / 'c'
verbs = re.findall(r'^  "(\w+)\|', (source / 'coniugazione.c').read_text(encoding='utf-8'), re.M)
foods = re.findall(r'\{ "un[a’]?", "(\w+)"', (source / 'mercato.c').read_text(encoding='utf-8'))
said = [set(re.findall(r'[\w’]+', ' '.join(card.decode().split('|')[:3]))) for card in cards]
FEWEST = 3


def two(i):
    digits = '0123456789abcdefghijklmnopqrstuvwxyz'
    return digits[i // 36] + digits[i % 36]


decks = {'coniugazione': {'': range(len(verbs))}, 'carta': {'': range(len(cards))}, 'mercato': {'': range(len(foods))}}
for line in (face / 'decks.txt').read_text(encoding='utf-8').splitlines():
    if not line or line[0] == '#':
        continue
    name, _, words = line.partition(':')
    chosen = {style: [] for style in decks}
    for word in words.split():
        found = {'coniugazione': [i for i, v in enumerate(verbs) if v == word], 'mercato': [i for i, f in enumerate(foods) if f == word],
                 'carta': [i for i, s in enumerate(said) if word in s]}
        assert any(found.values()), f'{name}: nothing has {word}'
        for style in decks:
            chosen[style] += [i for i in found[style] if i not in chosen[style]]
    print(name, {style: len(c) for style, c in chosen.items()})
    for style, c in chosen.items():
        if len(c) >= FEWEST:
            decks[style][name] = c
packed = {style: {name: ' '.join(map(two, c)) for name, c in d.items()} for style, d in decks.items()}
(face / 'src' / 'pkjs' / 'decks.js').write_text('// Made by tools/cards.py from decks.txt: a word is its place in its style\'s list, in base 36; \'\' has them all.\nmodule.exports = '
                                                + json.dumps(packed, indent=1, ensure_ascii=False) + ';\n', encoding='utf-8')
