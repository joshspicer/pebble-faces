#include "core/cards.h"
#include "core/data.h"
#include "core/large.h"
#include "core/paint.h"
#include "core/text.h"
#include "grades.h"
#include <stdlib.h>

// Reviews what's due, a card at a time: the middle button shows the answer; then the top one is Good and the bottom one Again, and the
// middle one turns them into Easy and Hard, and back. Before the next answer the top one takes the last grade back. A tab at the rim
// beside each says what it does. The phone has the next cards sent ahead, so there's nothing to wait for.
#define TEXT_W 172        // clear of the tabs
#define TEXT_H 152
#define TEXT_Y 50
#define TEXT_X 24         // of an answer, beside three; a question is in the middle,
#define TEXT_LOW 64       // unless there's a tab above the middle one, and it's taller than this;
#define TEXT_END 212      // a wide one is a little to the left, to end here at most: 8 px from the tab
#define TAB_R (28 * PX)
#define TAB_AT (118 * PX) // from the middle of the screen; its words are nearer
#define WORDS_AT (110 * PX)
#define TAB_LINE 13       // px between two words
#define TWICE_MS 500      // after an undo, in which the same button is only a second press of it
#define STARTED_MIN 60    // s: a shorter session doesn't say how long it was

typedef enum { DUE, PROBLEM, READY } Field; // of DATA (src/pkjs/index.js)
enum { TOP = 60, SIDE = 90, LOW = 120 }; // degrees: where the buttons are

static Window *s_window;
static Layer *s_canvas;
static Card s_card, s_was;         // and the one graded last
static bool s_any, s_open, s_more; // whether there's a card to do; whether its answer shows, and Easy and Hard with it
static bool s_undo, s_late;        // whether the last grade can be taken back; whether it turned out it couldn't
static int s_done;
static time_t s_started, s_ended;
static int64_t s_since; // ms: when the card came up
static int64_t s_undone; // and the last undo

static int64_t now_ms(void) {
  time_t s;
  uint16_t ms;
  time_ms(&s, &ms);
  return (int64_t)s * 1000 + ms;
}

// The next card without a grade. An open one stays, whatever the phone sends.
static void next(void) {
  int n = cards_count();
  char was[sizeof(s_card.id)];
  if (s_open) return;
  strcpy(was, s_any ? s_card.id : "");
  s_any = false;
  for (int i = 0; i < n && !s_any; i++) s_any = cards_read(i, &s_card) && !grades_has(&s_card);
  if (!s_any && !s_ended) s_ended = time(NULL);
  if (s_any) s_ended = 0;
  if (s_any && strcmp(was, s_card.id)) s_since = now_ms();
}

// How many are due, with those just done taken off if the phone doesn't know of them yet.
static int left(void) {
  int due = atoi(data_text(SLOT_DATA)) - grades_waiting();
  return due > 0 ? due : 0;
}

// What a button does, in a word, or two one above the other. Those that change nothing in Anki by themselves are darker.
static void tab(GContext *ctx, int degrees, const char *word, const char *second, bool strong) {
  Pt c = paint_polar(MIDDLE, WORDS_AT, DEG(degrees));
  int x = c.x / PX, y = c.y / PX;
  GColor color = strong ? GColorBlack : GColorWhite;
  paint_disc(ctx, paint_polar(MIDDLE, TAB_AT, DEG(degrees)), TAB_R, strong ? GColorWhite : GColorDarkGray);
  text_draw(ctx, word, F_GOTHIC_14B, x, second ? y - TAB_LINE / 2 : y, CENTER, color);
  if (second) text_draw(ctx, second, F_GOTHIC_14B, x, y + TAB_LINE - TAB_LINE / 2, CENTER, color);
}

static void draw_card(GContext *ctx) {
  char s[24];
  GSize size = cards_size(&s_card, GSize(TEXT_W, TEXT_H));
  bool beside = s_open || (s_undo && size.h > TEXT_LOW);
  int over = 130 + (size.w + 1) / 2 - TEXT_END;
  cards_draw(ctx, &s_card, s_open, GRect(beside ? TEXT_X : 130 - TEXT_W / 2 - (over > 0 ? over : 0), TEXT_Y, TEXT_W, TEXT_H), GColorWhite, GColorCyan);
  if (!s_open) {
    snprintf(s, sizeof(s), "%d left", left() ? left() : 1);
    if (!s_late) text_draw(ctx, s, F_GOTHIC_18, 130, 212, CENTER, GColorLightGray);
    tab(ctx, SIDE, "Show", NULL, true);
    return;
  }
  tab(ctx, TOP, s_more ? "Easy" : "Good", NULL, true);
  tab(ctx, SIDE, s_more ? "Good" : "Easy", s_more ? "Again" : "Hard", false);
  tab(ctx, LOW, s_more ? "Hard" : "Again", NULL, true);
}

static void draw_none(GContext *ctx) {
  char s[24], why[96];
  bool more = data_field(data_text(SLOT_DATA), READY, s, sizeof(s)) && atoi(s) > 0; // the phone has yet to hear that those are done
  if (!data_text(SLOT_DATA)[0]) {
    text_box(ctx, "Getting your cards", F_GOTHIC_24B, GRect(40, 80, 180, 100), GColorWhite);
  } else if ((left() || !data_field(data_text(SLOT_DATA), DUE, s, sizeof(s))) && data_field(data_text(SLOT_DATA), PROBLEM, why, sizeof(why))) {
    cards_words(ctx, why, F_GOTHIC_24B, GRect(36, 66, 188, 128), GColorWhite);
  } else if (more && left()) {
    text_box(ctx, connection_service_peek_pebble_app_connection() ? "Getting more" : "More when your phone's back", F_GOTHIC_24B, GRect(40, 80, 180, 100), GColorWhite);
  } else {
    int minutes = (s_ended - s_started + 30) / 60;
    paint_line(ctx, PT(112, 98), PT(125, 111), 7 * PX, GColorCyan);
    paint_line(ctx, PT(125, 111), PT(150, 82), 7 * PX, GColorCyan);
    snprintf(s, sizeof(s), s_done ? "%d done" : "All done", s_done);
    text_draw(ctx, s, F_GOTHIC_28B, 130, 150, CENTER, GColorWhite);
    snprintf(s, sizeof(s), minutes == 1 ? "%d minute" : "%d minutes", minutes);
    if (left()) snprintf(s, sizeof(s), "%d more in Anki", left());
    if (left() || (s_done && s_ended - s_started >= STARTED_MIN)) text_draw(ctx, s, F_GOTHIC_24, 130, 180, CENTER, GColorLightGray);
  }
}

static void draw(Layer *layer, GContext *ctx) {
  char clock[8];
  text_clock(time(NULL), clock, sizeof(clock));
  text_draw(ctx, clock, F_GOTHIC_18B, 130, 36, CENTER, GColorLightGray);
  if (s_any) draw_card(ctx); else draw_none(ctx);
  if (s_late && !s_open) text_draw(ctx, "Too late to undo", F_GOTHIC_18, 130, 212, CENTER, GColorLightGray);
  if (s_undo && !s_open) tab(ctx, TOP, "Undo", NULL, false);
}

static void changed(void) {
  next();
  layer_mark_dirty(s_canvas);
}

static void middle(ClickRecognizerRef r, void *ctx) {
  if (!s_any) return;
  if (s_open) s_more = !s_more; else s_late = false; // it's been seen
  s_open = true;
  layer_mark_dirty(s_canvas);
}

static void answer(const char *rating) {
  if (!s_any || !s_open) return;
  grades_add(&s_card, rating, now_ms() - s_since);
  s_done++;
  s_was = s_card;
  s_undo = true;
  s_open = s_more = s_any = false;
  changed();
}

// The last card again, with its answer, to grade it anew.
static void undo(void) {
  if (!s_undo || !grades_undo()) return;
  s_undo = s_late = false;
  s_card = s_was;
  s_any = s_open = true;
  s_ended = 0;
  s_since = s_undone = now_ms();
  s_done--;
  layer_mark_dirty(s_canvas);
}
// It couldn't be: the first grade stands, and it's said on the next question. On to that, unless the card was graded anew already.
static void too_late(bool its) {
  s_late = true;
  if (!s_open || !its) return;
  s_open = s_more = s_any = false;
  s_done++;
}

static void top(ClickRecognizerRef r, void *ctx) {
  int64_t since = now_ms() - s_undone;
  if (since >= 0 && since < TWICE_MS) return;
  if (s_open) answer(s_more ? "easy" : "good"); else undo();
}
static void bottom(ClickRecognizerRef r, void *ctx) { answer(s_more ? "hard" : "again"); }

static void clicks(void *ctx) {
  window_single_click_subscribe(BUTTON_ID_SELECT, middle);
  window_single_click_subscribe(BUTTON_ID_UP, top);
  window_single_click_subscribe(BUTTON_ID_DOWN, bottom);
}

static void inbox(DictionaryIterator *iter, void *ctx) {
  bool any = data_receive(iter);
  grades_receive(iter);
  bool its, late = grades_late(&s_card, &its);
  if (late) too_late(its);
  if (large_receive(iter)) grades_settle();
  else if (!any && !late) return;
  changed();
}
static void minute(struct tm *t, TimeUnits units) { layer_mark_dirty(s_canvas); }
static void connection(bool connected) {
  if (connected) grades_send();
  layer_mark_dirty(s_canvas);
}

int main(void) {
  data_load();
  large_load();
  grades_load();
  s_started = time(NULL);
  s_window = window_create();
  window_set_background_color(s_window, GColorBlack);
  window_set_click_config_provider(s_window, clicks);
  window_stack_push(s_window, true);
  s_canvas = layer_create(layer_get_bounds(window_get_root_layer(s_window)));
  layer_set_update_proc(s_canvas, draw);
  layer_add_child(window_get_root_layer(s_window), s_canvas);
  next();
  app_message_register_inbox_received(inbox);
  app_message_open(SLOT_COUNT * (SLOT_LEN + 8) + LARGE_LEN + 8, 96);
  tick_timer_service_subscribe(MINUTE_UNIT, minute);
  connection_service_subscribe((ConnectionHandlers){ .pebble_app_connection_handler = connection });
  app_event_loop();
  layer_destroy(s_canvas);
  window_destroy(s_window);
}
