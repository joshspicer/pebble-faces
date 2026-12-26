"""Packs Carta's deck: python3 tools/cards.py. faces/lancetta/cards.txt has a card a line: its two lines, `_` for the
blank, then the answer, the hint and the reason, bars between. Writes resources/CARDS.bin, the count, where each card
starts and where the last ends (16 bits each), then the text."""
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
