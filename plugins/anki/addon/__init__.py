"""Cards for Anki: gives AnkiConnect one more action, gradeCards, for grades given away from the computer. Each counts from when it was
given, as one does that AnkiWeb brings from a phone, and none is counted twice."""
import sys
import time

from aqt import gui_hooks

ANKI_CONNECT = "2055492159"
DAY = 24 * 3600
SUSPENDED, MINUTES, DAYS, DAY_LEARNING, PREVIEW = -1, 1, 2, 3, 4  # a card's queue in Anki
CLOSE = 50  # ms: a review's time is also its number, so one may move a little to be the only one with it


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
        logs.append((at, c.id, rating, c.ivl, c.ivl, c.factor, took, max(0, c.type - 1)))
        return "logged"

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
    return "graded"


def log(col, at, *review):
    """Adds a review to the history. Its number is its time, so it moves a little if that's taken."""
    while col.db.scalar("select 1 from revlog where id = ?", at):
        at += 1
    col.db.execute("insert into revlog values (?, ?, -1, ?, ?, ?, ?, ?, ?)", at, *review)


def grade_all(service, grades):
    col, logs = service.col, []
    if not grades:
        return []
    step = col.add_custom_undo_entry("Grades from your watch")
    done, changes = [], None
    for g in grades:
        done.append(grade(col, g["card"], int(g["ease"]), int(g["at"]), int(g["took"]), logs))
        changes = col.merge_undo_entries(step)  # after each: Anki keeps only the last 30 steps
    service.change(changes)
    for review in logs:  # last: Anki can't undo what's from before a change it isn't told of
        log(col, *review)
    return done


def add_action():
    """AnkiConnect finds an action by its name on its class, and what runs it in a table."""
    legacy, connect = sys.modules.get(ANKI_CONNECT + ".legacy"), sys.modules.get(ANKI_CONNECT)
    if not hasattr(legacy, "HANDLERS") or not hasattr(connect, "AnkiConnect"):
        return

    def run(self, name, p):
        return grade_all(self.service, p["grades"])

    def declared(self, grades):
        pass

    connect.AnkiConnect.gradeCards = connect.util.api()(declared)
    legacy.HANDLERS["gradeCards"] = run


gui_hooks.main_window_did_init.append(add_action)
