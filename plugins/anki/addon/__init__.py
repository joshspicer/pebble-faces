"""Cards for Anki: gives AnkiConnect two more actions. gradeCards is for grades given away from the computer: each counts from when it was
given, as one does that AnkiWeb brings from a phone, none is counted twice, and the last can be taken back. dueCards says which cards Anki
would show next in some decks."""
import sys
import time

from aqt import gui_hooks

ANKI_CONNECT = "2055492159"
DAY = 24 * 3600
SUSPENDED, MINUTES, DAYS, DAY_LEARNING, PREVIEW = -1, 1, 2, 3, 4  # a card's queue in Anki
CLOSE = 50  # ms: a review's time is also its number, so one may move a little to be the only one with it
KEEP = 50  # grades that can be taken back
before = {}  # by card and time, what a grade changed: the note's cards as they were, and how many the deck had done; None if only its history


def grade(col, card, rating, at, took, logs):
    """Gives a card a grade (1 to 4) from a time (ms) that may be days ago, and says what became of it. One that only goes in the card's
    history, as a later review decides when it's next, is added to `logs`."""
    from anki.errors import NotFoundError
    from anki.scheduler.v3 import CardAnswer

    try:
        c = col.get_card(int(card))
    except NotFoundError:
        return "gone"
    if col.db.scalar("select 1 from revlog where cid = ? and id between ? and ?", c.id, at, at + CLOSE) or any(l[:2] == (at, c.id) for l in logs):
        return "had"
    last = col.db.scalar("select max(id) from revlog where cid = ? and ease > 0", c.id) or 0
    if at <= last or c.queue in (SUSPENDED, PREVIEW):
        remember(c.id, at, None)
        logs.append((at, c.id, rating, c.ivl, c.ivl, c.factor, took, max(0, c.type - 1)))
        return "logged"

    deck, cards = c.odid or c.did, [col.get_card(i) for i in c.note().card_ids()]
    done = studied(col, deck)

    # Anki works out a card's next day from today, so for an answer of some days ago the card is moved to today first, and back after.
    end = col.sched.day_cutoff
    late = max(0, (end - 1 - at // 1000) // DAY)

    def move(days):
        if c.queue in (DAYS, DAY_LEARNING) or c.type == 2:
            if c.odid:
                c.odue += days
            else:
                c.due += days
        if c.last_review_time:
            c.last_review_time += days * DAY

    if late:
        move(late)
        col.update_card(c)
    c.start_timer()
    answer = col.sched.build_answer(card=c, states=col._backend.get_scheduling_states(c.id), rating=rating - 1)
    answer.answered_at_millis = at
    answer.milliseconds_taken = min(took, c.time_limit())
    col.sched.answer_card(answer)
    c.load()
    if c.queue == MINUTES:
        c.due += at // 1000 - int(time.time())
    else:
        c.due -= late
    col.update_card(c)
    remember(c.id, at, (cards, deck, [b - a for a, b in zip(done, studied(col, deck))]))
    return "graded"


def studied(col, deck):
    """How many new cards and reviews a deck has had today, and for how long (ms)."""
    d = col.decks.get(deck)
    return [d[k][1] if d[k][0] == col.sched.today else 0 for k in ("newToday", "revToday", "timeToday")]


def remember(card, at, what):
    before[card, at] = what
    while len(before) > KEEP:
        del before[next(iter(before))]


def take_back(col, card, at, after):
    """Makes a card, and the others of its note, as they were before a grade, unless it's had another since. What Anki can't undo is added
    to `after`, to call later: its review leaves the history, unless AnkiWeb has it, which would keep it; and it leaves the deck's count."""
    review = col.db.first("select id, usn from revlog where cid = ? and id between ? and ?", card, at, at + CLOSE)
    if (card, at) not in before or not review or review[0] != col.db.scalar("select max(id) from revlog where cid = ?", card):
        return "late"
    was = before.pop((card, at))
    if review[1] == -1:
        after.append(lambda: col.db.execute("delete from revlog where id = ?", review[0]))
    if was:
        cards, deck, (new, reviews, took) = was
        col.update_cards(cards)
        after.append(lambda: col._backend.update_stats(deck_id=deck, new_delta=-new, review_delta=-reviews, millisecond_delta=-took))
    return "back"


def log(col, at, *review):
    """Adds a review to the history. Its number is its time, so it moves a little if that's taken."""
    while col.db.scalar("select 1 from revlog where id = ?", at):
        at += 1
    col.db.execute("insert into revlog values (?, ?, -1, ?, ?, ?, ?, ?, ?)", at, *review)


def grade_all(service, grades):
    col, logs, after = service.col, [], []
    if not grades:
        return []
    step = col.add_custom_undo_entry("Grades from your watch")
    done, changes = [], None
    for g in grades:
        try:  # one it can't take doesn't hold up the rest
            card, ease, at = int(g["card"]), int(g["ease"]), int(g["at"])
            done.append(grade(col, card, ease, at, int(g["took"]), logs) if ease else take_back(col, card, at, after))
        except Exception as e:
            print("Cards for Anki:", repr(e))
            done.append("failed")
        changes = col.merge_undo_entries(step)  # after each: Anki keeps only the last 30 steps
    service.change(changes)
    for review in logs:  # last: Anki can't undo what's from before a change it isn't told of
        log(col, *review)
    for change in after:
        change()
    return done


own_step = None  # Anki's last undo step, if it was due_cards that left something to redo


def due_cards(col, decks, most):
    """The numbers of the cards Anki would show next in each deck, at most so many. It only says so of the deck that's selected, so each is
    selected for a moment: undoing that leaves the collection as it was, with nothing to sync. It would lose what the wearer can redo,
    though, so then, or if Anki is too old, the answer is None."""
    global own_step
    status = col.undo_status()
    if status.redo and status.last_step != own_step:
        return None
    out, current = {}, col.decks.get_current_id()
    for name in decks:
        deck = col.decks.id_for_name(name)
        if not deck:
            continue
        if deck != current:
            col.decks.set_current(deck)
        try:
            out[name] = [q.card.id for q in col.sched.get_queued_cards(fetch_limit=most).cards]
        except Exception as e:
            print("Cards for Anki:", repr(e))
            return None
        finally:
            if deck != current:
                col.undo()
                own_step = col.undo_status().last_step
    return out


def add_action():
    """AnkiConnect finds an action by its name on its class, and what runs it in a table."""
    legacy, connect = sys.modules.get(ANKI_CONNECT + ".legacy"), sys.modules.get(ANKI_CONNECT)
    if not hasattr(legacy, "HANDLERS") or not hasattr(connect, "AnkiConnect"):
        return

    def grade_cards(self, grades):
        pass

    def cards_due(self, decks, most):
        pass

    connect.AnkiConnect.gradeCards = connect.util.api()(grade_cards)
    connect.AnkiConnect.dueCards = connect.util.api()(cards_due)
    legacy.HANDLERS["gradeCards"] = lambda self, name, p: grade_all(self.service, p["grades"])
    legacy.HANDLERS["dueCards"] = lambda self, name, p: due_cards(self.service.col, p["decks"], p["most"])


gui_hooks.main_window_did_init.append(add_action)
