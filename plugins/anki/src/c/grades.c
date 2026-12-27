#include "grades.h"

#define MOST 64
#define EACH 8            // of them to a stored value
#define TOOK_MOST 60000   // ms, as Anki comes set
#define KEY(i) (0x67720000 + (i))
#define AGAIN_MS 20000     // for the phone to say it has one
#define NEAR 60           // s: a last grade further ahead than this is from before the clock was set back
#define UNDO "undo"        // the rating of one that takes back the one given at the same time
#define LATE "late"        // what the phone says it is when that can't be done

typedef struct { char id[16]; int16_t reviews; char rating[6]; uint32_t at; uint16_t took; } Grade; // at a time, in as many ms
_Static_assert(sizeof(Grade) * EACH <= PERSIST_DATA_MAX_LENGTH, "a stored value holds EACH");

static Grade s_grades[MOST]; // the oldest first; the phone has the first s_had, and has been sent the first s_sent
static int s_count, s_had, s_sent, s_told; // it may have heard of the first s_told: those sent, though it hasn't answered
static Grade s_last;                 // the last given, while it can be taken back
static uint32_t s_at;                // when the last was given: no two are in the same second, as that's how the phone tells them apart
static bool s_there, s_sending; // whether the phone has spoken: before that, a message to it is lost
static Grade s_late;                 // the undo that couldn't be done, until that's told
static AppTimer *s_again;

static bool is(const Grade *g, const char *id, int reviews) { return !strcmp(g->id, id) && g->reviews == reviews; }
static bool undoes(const Grade *g) { return !strcmp(g->rating, UNDO); }

// Stores what the phone hasn't got: the rest is only of use until the app closes.
static void store(void) {
  int n = s_count - s_had;
  for (int i = 0; i * EACH < MOST; i++) {
    int here = n - i * EACH;
    if (here > EACH) here = EACH;
    if (here > 0) persist_write_data(KEY(i), &s_grades[s_had + i * EACH], here * sizeof(Grade));
    else persist_delete(KEY(i));
  }
}

void grades_load(void) {
  for (int i = 0; i * EACH < MOST && persist_exists(KEY(i)); i++) {
    int got = persist_read_data(KEY(i), &s_grades[s_count], EACH * sizeof(Grade));
    if (got > 0) s_count += got / sizeof(Grade);
  }
}

static void again(void *ctx) {
  s_again = NULL;
  s_sent = s_had;
  s_sending = false;
  grades_send();
}

static void sent(DictionaryIterator *iter, void *ctx) {
  if (!s_sending) return;
  s_sending = false;
  s_sent++;
  grades_send();
}
static void failed(DictionaryIterator *iter, AppMessageResult why, void *ctx) { s_sending = false; }

void grades_send(void) {
  DictionaryIterator *out;
  if (!s_there || s_had == s_count) return;
  if (!s_again) s_again = app_timer_register(AGAIN_MS, again, NULL);
  if (s_sending || s_sent == s_count) return;
  app_message_register_outbox_sent(sent);
  app_message_register_outbox_failed(failed);
  if (app_message_outbox_begin(&out) != APP_MSG_OK) return;
  const Grade *g = &s_grades[s_sent];
  dict_write_cstring(out, MESSAGE_KEY_CARD, g->id);
  dict_write_int32(out, MESSAGE_KEY_REVIEWS, g->reviews);
  dict_write_cstring(out, MESSAGE_KEY_GRADE, g->rating);
  dict_write_uint32(out, MESSAGE_KEY_AT, g->at);
  dict_write_uint32(out, MESSAGE_KEY_TOOK, g->took);
  s_sending = app_message_outbox_send() == APP_MSG_OK;
  if (s_sending && s_told <= s_sent) s_told = s_sent + 1;
}

static void forget(int i) {
  memmove(&s_grades[i], &s_grades[i + 1], (--s_count - i) * sizeof(Grade));
  s_had--;
  s_sent--;
  s_told--;
}

static bool add(const Grade *g) {
  if (s_count == MOST && s_had) forget(0);
  if (s_count == MOST) return false;
  s_grades[s_count++] = *g;
  store();
  grades_send();
  return true;
}

void grades_add(const Card *card, const char *rating, int took) {
  Grade g = { .reviews = card->reviews, .at = time(NULL), .took = took < TOOK_MOST ? took : TOOK_MOST };
  if (g.at <= s_at && s_at - g.at < NEAR) g.at = s_at + 1;
  s_at = g.at;
  strncpy(g.id, card->id, sizeof(g.id) - 1);
  strncpy(g.rating, rating, sizeof(g.rating) - 1);
  s_last = add(&g) ? g : (Grade){ .at = 0 };
}

bool grades_undo(void) {
  Grade g = s_last;
  s_last.at = 0;
  if (!g.at) return false;
  if (s_count > s_told) { // the phone hasn't heard of it
    s_count--;
    store();
    return true;
  }
  strcpy(g.rating, UNDO);
  return add(&g);
}

bool grades_late(const Card *card, bool *its) {
  bool late = s_late.at;
  *its = late && is(&s_late, card->id, card->reviews);
  s_late.at = 0;
  return late;
}

static bool undone(const Grade *g) {
  for (int i = 0; i < s_count; i++) if (undoes(&s_grades[i]) && is(&s_grades[i], g->id, g->reviews) && s_grades[i].at == g->at) return true;
  return false;
}

bool grades_has(const Card *card) {
  for (int i = 0; i < s_count; i++) if (is(&s_grades[i], card->id, card->reviews) && !undone(&s_grades[i])) return true;
  return false;
}
int grades_waiting(void) {
  int n = 0;
  for (int i = 0; i < s_count; i++) n += undoes(&s_grades[i]) ? -1 : 1;
  return n;
}

void grades_receive(DictionaryIterator *iter) {
  Tuple *id = dict_find(iter, MESSAGE_KEY_CARD), *reviews = dict_find(iter, MESSAGE_KEY_REVIEWS), *what = dict_find(iter, MESSAGE_KEY_GRADE);
  const Grade *next = &s_grades[s_had];
  const char *rating = what ? what->value->cstring : next->rating;
  s_there = true;
  // They're answered in the order they're sent; one that's skipped goes again.
  if (id && reviews && s_had < s_sent && is(next, id->value->cstring, reviews->value->int32) && (!strcmp(rating, next->rating) || !strcmp(rating, LATE))) {
    Grade g = *next;
    s_had++;
    if (undoes(&g)) { // done with, and the one it took back
      bool late = !strcmp(rating, LATE);
      if (late) s_late = g;
      for (int i = s_had - 1; i >= 0; i--) if (is(&s_grades[i], g.id, g.reviews) && s_grades[i].at == g.at && (undoes(&s_grades[i]) || !late)) forget(i);
    }
    store();
    if (s_again) app_timer_cancel(s_again);
    s_again = NULL;
  }
  grades_send();
}

void grades_settle(void) {
  static Card card;
  int n = cards_count();
  for (int i = s_had - 1; i >= 0; i--) {
    bool there = false;
    for (int k = 0; k < n && !there; k++) there = cards_read(k, &card) && is(&s_grades[i], card.id, card.reviews);
    if (!there) forget(i);
  }
}
