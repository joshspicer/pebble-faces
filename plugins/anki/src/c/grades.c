#include "grades.h"

#define MOST 60
#define EACH 10           // of them to a stored value
#define KEY(i) (0x67720000 + (i))
#define AGAIN_MS 5000

typedef struct { char id[16]; int16_t reviews; char rating[6]; } Grade;
_Static_assert(sizeof(Grade) * EACH <= PERSIST_DATA_MAX_LENGTH, "a stored value holds EACH");

static Grade s_grades[MOST]; // the oldest first; the first s_sent have gone to the phone
static int s_count, s_sent;
static bool s_sending;

// Stores what's unsent: the rest is only of use until the app closes.
static void store(void) {
  int n = s_count - s_sent;
  for (int i = 0; i * EACH < MOST; i++) {
    int here = n - i * EACH;
    if (here > EACH) here = EACH;
    if (here > 0) persist_write_data(KEY(i), &s_grades[s_sent + i * EACH], here * sizeof(Grade));
    else persist_delete(KEY(i));
  }
}

void grades_load(void) {
  for (int i = 0; i * EACH < MOST && persist_exists(KEY(i)); i++) {
    int got = persist_read_data(KEY(i), &s_grades[s_count], EACH * sizeof(Grade));
    if (got > 0) s_count += got / sizeof(Grade);
  }
}

static void sent(DictionaryIterator *iter, void *ctx) {
  if (!s_sending) return;
  s_sending = false;
  s_sent++;
  store();
  grades_send();
}
static void retry(void *ctx) { grades_send(); }
static void failed(DictionaryIterator *iter, AppMessageResult why, void *ctx) {
  if (!s_sending) return;
  s_sending = false;
  app_timer_register(AGAIN_MS, retry, NULL);
}

void grades_send(void) {
  DictionaryIterator *out;
  if (s_sending || s_sent == s_count || !connection_service_peek_pebble_app_connection()) return;
  app_message_register_outbox_sent(sent);
  app_message_register_outbox_failed(failed);
  if (app_message_outbox_begin(&out) != APP_MSG_OK) {
    app_timer_register(AGAIN_MS, retry, NULL);
    return;
  }
  const Grade *g = &s_grades[s_sent];
  dict_write_cstring(out, MESSAGE_KEY_CARD, g->id);
  dict_write_int32(out, MESSAGE_KEY_REVIEWS, g->reviews);
  dict_write_cstring(out, MESSAGE_KEY_GRADE, g->rating);
  s_sending = app_message_outbox_send() == APP_MSG_OK;
  if (!s_sending) app_timer_register(AGAIN_MS, retry, NULL);
}

static void forget(int i) {
  memmove(&s_grades[i], &s_grades[i + 1], (--s_count - i) * sizeof(Grade));
  s_sent--;
}

void grades_add(const Card *card, const char *rating) {
  if (s_count == MOST && s_sent) forget(0);
  if (s_count == MOST) return;
  Grade *g = &s_grades[s_count++];
  *g = (Grade){ .reviews = card->reviews };
  strncpy(g->id, card->id, sizeof(g->id) - 1);
  strncpy(g->rating, rating, sizeof(g->rating) - 1);
  store();
  grades_send();
}

static bool is(const Grade *g, const Card *c) { return !strcmp(g->id, c->id) && g->reviews == c->reviews; }

bool grades_has(const Card *card) {
  for (int i = 0; i < s_count; i++) if (is(&s_grades[i], card)) return true;
  return false;
}
int grades_waiting(void) { return s_count; }

void grades_settle(void) {
  static Card card;
  int n = cards_count();
  for (int i = s_sent - 1; i >= 0; i--) {
    bool there = false;
    for (int k = 0; k < n && !there; k++) there = cards_read(k, &card) && is(&s_grades[i], &card);
    if (!there) forget(i);
  }
}
