#include "core/cards.h"
#include "core/data.h"
#include "core/large.h"
#include "core/paint.h"
#include "core/text.h"
#include "grades.h"
#include <stdlib.h>

// Reviews what's due in Anki, a card at a time: the middle button shows the answer; then the top one is Good and the bottom one Again,
// each marked by a tab at the rim beside it. The phone has the next cards sent ahead, so there's nothing to wait for.
#define TEXT_X 24
#define TEXT_W 172        // clear of the tabs
#define TEXT_MIDDLE (TEXT_X + TEXT_W / 2)
#define TAB_R (24 * PX)
#define TAB_AT (117 * PX) // from the middle of the screen
#define STARTED_MIN 60    // s: a shorter session doesn't say how long it was

typedef enum { DUE, PROBLEM, READY } Field; // of DATA (src/pkjs/index.js)
typedef enum { TAB_FLIP, TAB_GOOD, TAB_AGAIN } Tab;

static Window *s_window;
static Layer *s_canvas;
static Card s_card;
static bool s_any, s_open; // whether there's a card to do; whether its answer shows
static int s_done;
static time_t s_started, s_ended;

// The next card without a grade. An open one stays, whatever the phone sends.
static void next(void) {
  int n = cards_count();
  if (s_open) return;
  s_any = false;
  for (int i = 0; i < n && !s_any; i++) s_any = cards_read(i, &s_card) && !grades_has(&s_card);
  if (!s_any && !s_ended) s_ended = time(NULL);
  if (s_any) s_ended = 0;
}

// How many are due, with those just done taken off if the phone doesn't know of them yet.
static int left(void) {
  int due = atoi(data_text(SLOT_DATA)) - grades_waiting();
  return due > 0 ? due : 0;
}

static void tab(GContext *ctx, Tab kind, int degrees) {
  Pt at = paint_polar(MIDDLE, TAB_AT, DEG(degrees)), c = paint_polar(MIDDLE, TAB_AT - 5 * PX, DEG(degrees));
  paint_disc(ctx, at, TAB_R, GColorWhite);
  if (kind == TAB_FLIP) {
    for (int i = -1; i <= 1; i++) paint_disc(ctx, (Pt){ c.x, c.y + i * 9 * PX }, 3 * PX, GColorBlack);
  } else if (kind == TAB_GOOD) {
    Pt low = { c.x - 3 * PX, c.y + 6 * PX };
    paint_line(ctx, (Pt){ c.x - 9 * PX, c.y }, low, 4 * PX, GColorBlack);
    paint_line(ctx, low, (Pt){ c.x + 8 * PX, c.y - 7 * PX }, 4 * PX, GColorBlack);
  } else {
    paint_line(ctx, (Pt){ c.x - 6 * PX, c.y - 6 * PX }, (Pt){ c.x + 6 * PX, c.y + 6 * PX }, 4 * PX, GColorBlack);
    paint_line(ctx, (Pt){ c.x - 6 * PX, c.y + 6 * PX }, (Pt){ c.x + 6 * PX, c.y - 6 * PX }, 4 * PX, GColorBlack);
  }
}

static void draw_card(GContext *ctx) {
  char s[24];
  if (!s_open) {
    text_box(ctx, s_card.front, F_GOTHIC_28B, GRect(TEXT_X, 54, TEXT_W, 144), GColorWhite);
    snprintf(s, sizeof(s), "%d left", left() ? left() : 1);
    text_draw(ctx, s, F_GOTHIC_18, TEXT_MIDDLE, 212, CENTER, GColorLightGray);
    tab(ctx, TAB_FLIP, 90);
    return;
  }
  text_box(ctx, s_card.front, F_GOTHIC_18B, GRect(TEXT_X + 8, 52, TEXT_W - 8, 58), GColorLightGray);
  text_box(ctx, s_card.back, F_GOTHIC_28B, GRect(TEXT_X, 114, TEXT_W, 92), GColorCyan);
  tab(ctx, TAB_GOOD, 60);
  tab(ctx, TAB_AGAIN, 120);
}

static void draw_none(GContext *ctx) {
  char s[24], why[96];
  bool more = data_field(data_text(SLOT_DATA), READY, s, sizeof(s)) && atoi(s) > 0; // the phone has yet to hear that those are done
  if (!data_text(SLOT_DATA)[0]) {
    text_box(ctx, "Getting your cards", F_GOTHIC_24B, GRect(40, 80, 180, 100), GColorWhite);
  } else if ((left() || !data_field(data_text(SLOT_DATA), DUE, s, sizeof(s))) && data_field(data_text(SLOT_DATA), PROBLEM, why, sizeof(why))) {
    text_box(ctx, why, F_GOTHIC_24B, GRect(36, 66, 188, 128), GColorWhite);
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
  text_draw(ctx, clock, F_GOTHIC_18B, s_any ? TEXT_MIDDLE : 130, 36, CENTER, GColorLightGray);
  if (s_any) draw_card(ctx); else draw_none(ctx);
}

static void changed(void) {
  next();
  layer_mark_dirty(s_canvas);
}

static void flip(ClickRecognizerRef r, void *ctx) {
  if (!s_any) return;
  s_open = true;
  layer_mark_dirty(s_canvas);
}

static void answer(const char *rating) {
  if (!s_any || !s_open) return;
  grades_add(&s_card, rating);
  s_done++;
  s_open = false;
  changed();
}
static void good(ClickRecognizerRef r, void *ctx) { answer("good"); }
static void again(ClickRecognizerRef r, void *ctx) { answer("again"); }

static void clicks(void *ctx) {
  window_single_click_subscribe(BUTTON_ID_SELECT, flip);
  window_single_click_subscribe(BUTTON_ID_UP, good);
  window_single_click_subscribe(BUTTON_ID_DOWN, again);
}

static void inbox(DictionaryIterator *iter, void *ctx) {
  bool any = data_receive(iter);
  grades_receive(iter);
  if (large_receive(iter)) grades_settle();
  else if (!any) return;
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
  app_message_open(SLOT_COUNT * (SLOT_LEN + 8) + LARGE_LEN + 8, 64);
  tick_timer_service_subscribe(MINUTE_UNIT, minute);
  connection_service_subscribe((ConnectionHandlers){ .pebble_app_connection_handler = connection });
  app_event_loop();
  layer_destroy(s_canvas);
  window_destroy(s_window);
}
