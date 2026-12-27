"""The add-on for Anki (plugins/anki/addon) in Anki itself, without its windows: python tests/addon_test.py, with `pip install anki`."""
import os, sys, tempfile, time, types

os.environ["ANKI_TEST_MODE"] = "1"  # intervals aren't random
aqt = types.ModuleType("aqt")
aqt.gui_hooks = types.SimpleNamespace(main_window_did_init=[])
sys.modules["aqt"] = aqt
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "../plugins/anki"))
sys.dont_write_bytecode = True
import addon
from anki.collection import Collection

DAY = 86400


def collection(decks=("A", "B"), each=6):
    col = Collection(tempfile.mkdtemp() + "/collection.anki2")
    col.set_config("fsrs", True)
    preset = col.decks.get_config(1)
    preset["new"]["bury"] = preset["rev"]["bury"] = True
    col.decks.update_config(preset)
    for deck in decks:
        for i in range(each):
            note = col.new_note(col.models.by_name("Basic (and reversed card)"))
            note.fields = [f"{deck} {i}", "back"]
            col.add_note(note, col.decks.id(deck))
    return col


def service(col):
    return types.SimpleNamespace(col=col, change=lambda changes: None)


def give(col, *grades):
    return addon.grade_all(service(col), [dict(card=str(c), ease=e, at=at, took=3000) for c, e, at in grades])


def state(col):
    """All that a grade changes."""
    rows = [r[:4] + r[6:] for r in col.db.all("select * from cards order by id")]  # but for when it was changed
    return rows, col.db.all("select * from revlog order by id"), addon.studied(col, col.decks.id("A")), addon.studied(col, col.decks.id("A::Sub"))


def answer(col, card, ease):
    c = col.get_card(card)
    c.start_timer()
    col.sched.answerCard(c, ease)


def test_taken_back():
    col, now = collection(("A", "A::Sub", "B")), int(time.time() * 1000)
    cards = list(col.find_cards('"deck:A::Sub"'))
    answer(col, cards[2], 4)  # one in review
    done = col.get_card(cards[2])
    done.due -= done.ivl
    done.last_review_time -= done.ivl * DAY
    col.update_card(done)
    col.db.execute("update revlog set id = id - ?", done.ivl * DAY * 1000)
    for card in (cards[0], cards[2]):
        for ease in (1, 2, 3, 4):
            for ago in (0, 2 * DAY * 1000 if card == cards[0] else 1000):
                was, at = state(col), now - ago
                assert give(col, (card, ease, at)) == ["graded"]
                assert state(col) != was
                assert give(col, (card, 0, at)) == ["back"]
                assert state(col) == was, (card, ease, ago)
    assert give(col, (cards[0], 0, now)) == ["late"], "it's back already"
    assert give(col, (cards[0], 3, now), (cards[0], 0, now), (cards[0], 1, now + 5)) == ["graded", "back", "graded"]
    assert col.db.list("select ease from revlog where cid = ?", cards[0]) == [1]
    answer(col, cards[0], 3)
    assert give(col, (cards[0], 0, now + 5)) == ["late"], "it's had another"
    assert "ok" in col.fix_integrity()[0].lower() or col.fix_integrity()[1]


def test_already_on_ankiweb():
    col, at = collection(), int(time.time() * 1000)
    card = col.find_cards("deck:A")[0]
    was = state(col)[0]
    give(col, (card, 3, at))
    col.db.execute("update revlog set usn = 7")
    assert give(col, (card, 0, at)) == ["back"]
    assert state(col)[0] == was and col.db.scalar("select count() from revlog") == 1


def test_one_that_cant_be_taken():
    col, at = collection(), int(time.time() * 1000)
    a, b = col.find_cards("deck:A")[:3:2]
    bad = [dict(card=str(a), ease=3, at=None, took=0), dict(card="x", ease=3, at=at, took=0), dict(card=str(b), ease=3, at=at, took=0)]
    assert addon.grade_all(service(col), bad) == ["failed", "failed", "graded"]


def test_queue_leaves_no_trace():
    col = collection()
    a, b = col.decks.id("A"), col.decks.id("B")
    col.decks.set_current(b)
    want = [q.card.id for q in col.sched.get_queued_cards(fetch_limit=9).cards]
    col.decks.set_current(a)
    note = col.new_note(col.models.by_name("Basic"))
    note.fields = ["last", "back"]
    col.add_note(note, a)

    def trace():
        return col.mod, col.db.scalar("select max(mtime_secs) from config"), col.db.scalar("select max(usn) from cards"), col.undo_status().undo, col.decks.get_current_id()

    was = trace()
    time.sleep(1.1)
    shown = col.sched.get_queued_cards(fetch_limit=1).cards[0]  # on the computer's screen as it's asked
    for _ in range(40):
        out = addon.due_cards(col, ["A", "B", "Gone"], 9)
        assert out == {"A": [q.card.id for q in col.sched.get_queued_cards(fetch_limit=9).cards], "B": want}
        assert trace() == was
    answer(col, shown.card.id, 3)
    for k in range(3):
        col.undo()  # the answer, the note, and one of those before it
    assert col.undo_status().redo
    kept = col.undo_status().redo
    assert addon.due_cards(col, ["A", "B"], 9) is None and col.undo_status().redo == kept
    col.redo()


for name, run in list(globals().items()):
    if name.startswith("test_"):
        run()
        print("ok", name[5:].replace("_", " "))
