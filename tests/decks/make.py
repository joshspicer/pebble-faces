"""Makes the packages here with Anki itself (pip install anki; ANKI_TEST_MODE=1 keeps its intervals from being random), from made-up cards:
new.apkg and old.apkg as it exports now and did before 2022, older.apkg as in 2012; and anki.json, what Anki says of each card, and of
cards graded at random over months, for the plugin's own reader and scheduler to agree with."""
import datetime, json, os, random, tempfile, zipfile
from anki.collection import Collection, ExportAnkiPackageOptions

here, words = os.path.dirname(os.path.abspath(__file__)), "vento nuvola perché città là-bas niño straße 雨 😀 è <b>sera</b> &amp; così".split()
random.seed(5)
FACTS = ["type", "queue", "due", "ivl", "reps", "lapses", "left"]


def pick(n):
    return " ".join(random.choice(words) for _ in range(n))


def pass_days(col, card, days):
    """Lets days pass for a card, by moving its times back."""
    card.last_review_time -= days * 86400
    if card.queue in (2, 3):
        card.due -= days
    col.update_card(card)
    card.load()


def answer(col, cid, ease, days):
    card = col.get_card(cid)
    if days:
        pass_days(col, card, days)
    card.start_timer()
    col.sched.answerCard(card, ease)
    card.load()
    return card


def package():
    col = Collection(tempfile.mkdtemp() + "/collection.anki2")
    col.set_config("fsrs", True)
    preset = col.decks.add_config("mine")
    preset["new"].update(perDay=7, delays=[2, 20])
    preset["desiredRetention"] = 0.85
    col.decks.update_config(preset)
    decks = [col.decks.id("Italiano::Verbi"), col.decks.id("Meteo")]
    meteo = col.decks.get(decks[1])
    meteo["conf"] = preset["id"]
    col.decks.save(meteo)
    hint = col.models.copy(col.models.by_name("Basic"))
    hint["name"] = "Hint"
    col.models.add_field(hint, col.models.new_field("Hint"))
    hint["tmpls"][0].update(qfmt="{{#Hint}}?{{/Hint}}{{^Hint}}!{{/Hint}} {{Front}} {{hint:Hint}}{{#Tags}} ({{Tags}}){{/Tags}}", afmt="{{FrontSide}}\n\n<hr id=answer>\n\n{{Back}}, {{Hint}} {{Subdeck}}")
    col.models.update_dict(hint)
    for i in range(48):
        kind = ["Basic", "Basic (and reversed card)", "Cloze", "Basic (type in the answer)", "Hint", "Basic"][i % 6]
        note = col.new_note(col.models.by_name(kind))
        note.fields[:2] = [pick(2) + f" {i}", pick(3 if i % 5 else 60)]
        if kind == "Cloze":
            note.fields[:2] = [f"{i} The {{{{c1::{pick(1)}}}}} and {{{{c2::{pick(1)}::which}}}}, {{{{c1::more {{{{c3::nested}}}} words}}}}", ""]
        if kind == "Hint":
            note.fields[2] = "a clue" if i % 4 else ""
            note.tags = ["one", "two"] if i % 3 else []
        if i % 12 == 5:
            note.fields[0] = '<img src="x.png">'
        col.add_note(note, decks[i % 2])
    cards = list(col.find_cards(""))
    for cid in random.sample(cards, 45):
        for k in range(random.randint(1, 5)):
            answer(col, cid, random.choice([1, 2, 3, 3, 4]), random.choice([0, 1, 4]) if k else 0)
    col.sched.suspend_cards(cards[:3])
    out = {}
    for cid in cards:
        c = col.get_card(cid)
        typed = lambda html, by: html.replace("[[type:Back]]", by)
        m = c.memory_state
        out[cid] = dict(question=typed(c.question(), ""), answer=typed(c.answer(), c.note().fields[1]), deck=col.decks.name(c.did), today=col.sched.today,
                        memory=[m.stability, m.difficulty] if m else None, last=c.last_review_time, facts=[int(getattr(c, f)) for f in FACTS])
    for name, legacy in (("new", False), ("old", True)):
        options = ExportAnkiPackageOptions(with_scheduling=True, with_deck_configs=True, with_media=False, legacy=legacy)
        col.export_anki_package(out_path=f"{here}/{name}.apkg", options=options, limit=None)
    with zipfile.ZipFile(f"{here}/old.apkg") as old, zipfile.ZipFile(f"{here}/older.apkg", "w", zipfile.ZIP_DEFLATED) as older:
        older.writestr("collection.anki2", old.read("collection.anki21"))
        older.writestr("media", "{}")
    return out


PRESETS = [{}, {"learn": [1], "relearn": []}, {"learn": [], "relearn": [10]}, {"learn": [0.5, 15, 2880], "relearn": [5, 60]}, {"retention": 0.8},
           {"weights": [0.4, 1.1, 3.1, 15.4, 7.1, 0.53, 1.7, 0.004, 1.5, 0.12, 1.0, 1.9, 0.11, 0.29, 2.2, 0.23, 2.9, 0.5, 0.6]},
           {"weights": [0.4, 0.6, 2.4, 5.8, 4.93, 0.94, 0.86, 0.01, 1.49, 0.14, 0.94, 2.18, 0.05, 0.34, 1.26, 0.29, 2.61]}]


def answers():
    """For each preset, cards as [grade, days since the last, type, due (days, or seconds), interval, steps left, stability, difficulty, lapses] each time."""
    col = Collection(tempfile.mkdtemp() + "/collection.anki2")
    col.set_config("fsrs", True)
    out = []
    for p in PRESETS:
        c = col.decks.add_config("p")
        c["new"]["delays"], c["lapse"]["delays"], c["desiredRetention"] = p.get("learn", [1, 10]), p.get("relearn", [10]), p.get("retention", 0.9)
        if "weights" in p:
            c["fsrsParams5" if len(p["weights"]) == 19 else "fsrsWeights"] = p["weights"]
        col.decks.update_config(c)
        did = col.decks.id(f"d{len(out)}")
        deck = col.decks.get(did)
        deck["conf"] = c["id"]
        col.decks.save(deck)
        cards = []
        for i in range(12):
            note = col.new_note(col.models.by_name("Basic"))
            note.fields[0] = str(i)
            col.add_note(note, did)
            cid, seq = note.cards()[0].id, []
            for k in range(9):
                before = col.get_card(cid)
                days = random.choice([0, 1, max(1, before.ivl), before.ivl + 3, before.ivl * 2]) if k and before.queue in (2, 3) else 0
                ease = random.choice([1, 2, 3, 3, 3, 4])
                c = answer(col, cid, ease, days)
                due = (c.due - col.sched.today) * (1 if c.queue == 2 else 86400) if c.queue in (2, 3) else c.due - c.last_review_time
                seq.append([ease, days, int(c.type), due, c.ivl, c.left % 1000, round(c.memory_state.stability, 4), round(c.memory_state.difficulty, 3), c.lapses])
            cards.append(seq)
        out.append(dict(preset=p, cards=cards))
    return out


today = (datetime.datetime.now() - datetime.timedelta(hours=4)).date() - datetime.date(1970, 1, 1)
json.dump(dict(day=today.days, cards=package(), answers=answers()), open(here + "/anki.json", "w"), ensure_ascii=False, separators=(",", ":"))
