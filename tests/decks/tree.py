"""Makes, with Anki itself (as make.py), a deck whose limits are on the empty deck at its top: tree.apkg has all of it, branch.apkg only
Big::Two, and tree.json says which new cards Anki gives in a day, in its order."""
import json, os, tempfile
from anki.collection import Collection, DeckIdLimit, ExportAnkiPackageOptions

here = os.path.dirname(os.path.abspath(__file__))
col = Collection(tempfile.mkdtemp() + "/collection.anki2")
none = col.decks.add_config("none new")
none["new"]["perDay"] = 0
col.decks.update_config(none)
cards = {}
for k in range(30):  # a card to each deck in turn
    for name in ("One", "Two", "Two::Deep", "Shut"):
        note = col.new_note(col.models.by_name("Basic"))
        note.fields = [f"{name} {k}", "back"]
        col.add_note(note, col.decks.id("Big::" + name))
        cards[note.cards()[0].id] = note.fields[0]
shut = col.decks.get(col.decks.id("Big::Shut"))
shut["conf"] = none["id"]
col.decks.save(shut)
one = col.decks.get(col.decks.id("Big::One"))
one["newLimit"] = 8
col.decks.save(one)
first = list(col.find_cards("deck:Big::One"))
col.sched.reposition_new_cards(first[-3:], starting_from=0, step_size=1, randomize=False, shift_existing=False)
big = col.decks.id("Big")
col.decks.set_current(big)
queue = [cards[q.card.id] for q in col.sched.get_queued_cards(fetch_limit=200).cards]
options = ExportAnkiPackageOptions(with_scheduling=True, with_deck_configs=True, with_media=False, legacy=False)
for name, deck in (("tree", big), ("branch", col.decks.id("Big::Two"))):
    col.export_anki_package(out_path=f"{here}/{name}.apkg", options=options, limit=DeckIdLimit(deck))
json.dump(queue, open(here + "/tree.json", "w"), separators=(",", ":"))
