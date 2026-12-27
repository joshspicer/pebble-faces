#include "core/cards.h"
#include "core/data.h"
#include "core/large.h"
#include "core/paint.h"
#include "core/text.h"
#include "grades.h"
#include <stdlib.h>

// Reviews what's due, a card at a time: the middle button shows the answer; then the top one is Good and the bottom one Again, and the
// middle one turns them into Easy and Hard. Each is marked by a tab at the rim beside it. The phone has the next cards sent ahead, so there's nothing to wait for.
#define TEXT_X 24
#define TEXT_W 172        // clear of the tabs
#define TEXT_MIDDLE (TEXT_X + TEXT_W / 2)
#define TAB_R (24 * PX)
#define TAB_AT (117 * PX) // from the middle of the screen
#define STARTED_MIN 60    // s: a shorter session doesn't say how long it was

typedef enum { DUE, PROBLEM, READY } Field; // of DATA (src/pkjs/index.js)
typedef enum { TAB_MORE, TAB_GOOD, TAB_AGAIN, TAB_EASY, TAB_HARD } Tab;

static Window *s_window;
static Layer *s_canvas;
static Card s_card;
static bool s_any, s_open, s_more; // whether there's a card to do; whether its answer shows, and Easy and Hard with it
static int s_done;
static time_t s_started, s_ended;
static int64_t s_since; // ms: when the card came up

static int64_t now_ms(void) {
  uint16_t ms;
  time_t s = time_ms(NULL, &ms);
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

static void tick(GContext *ctx, Pt c) {
  Pt low = { c.x - 3 * PX, c.y + 6 * PX };
  paint_line(ctx, (Pt){ c.x - 9 * PX, c.y }, low, 4 * PX, GColorBlack);
  paint_line(ctx, low, (Pt){ c.x + 8 * PX, c.y - 7 * PX }, 4 * PX, GColorBlack);
}

static void tab(GContext *ctx, Tab kind, int degrees) {
  Pt at = paint_polar(MIDDLE, TAB_AT, DEG(degrees)), c = paint_polar(MIDDLE, TAB_AT - 5 * PX, DEG(degrees));
  paint_disc(ctx, at, TAB_R, GColorWhite);
  if (kind == TAB_MORE) {
    for (int i = -1; i <= 1; i++) paint_disc(ctx, (Pt){ c.x, c.y + i * 9 * PX }, 3 * PX, GColorBlack);
  } else if (kind == TAB_GOOD) {
    tick(ctx, c);
  } else if (kind == TAB_AGAIN) {
    paint_line(ctx, (Pt){ c.x - 6 * PX, c.y - 6 * PX }, (Pt){ c.x + 6 * PX, c.y + 6 * PX }, 4 * PX, GColorBlack);
    paint_line(ctx, (Pt){ c.x - 6 * PX, c.y + 6 * PX }, (Pt){ c.x + 6 * PX, c.y - 6 * PX }, 4 * PX, GColorBlack);
  } else {
    text_draw(ctx, kind == TAB_EASY ? "Easy" : "Hard", F_GOTHIC_14B, c.x / PX, c.y / PX, CENTER, GColorBlack);
  }
}

static void draw_card(GContext *ctx) {
  char s[24];
  cards_draw(ctx, &s_card, s_open, GRect(TEXT_X, 50, TEXT_W, 152), GColorWhite, GColorCyan);
  if (!s_open) {
    snprintf(s, sizeof(s), "%d left", left() ? left() : 1);
    text_draw(ctx, s, F_GOTHIC_18, TEXT_MIDDLE, 212, CENTER, GColorLightGray);
    tab(ctx, TAB_MORE, 90);
    return;
  }
  tab(ctx, s_more ? TAB_EASY : TAB_GOOD, 60);
  tab(ctx, TAB_MORE, 90);
  tab(ctx, s_more ? TAB_HARD : TAB_AGAIN, 120);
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
  text_draw(ctx, clock, F_GOTHIC_18B, s_any ? TEXT_MIDDLE : 130, 36, CENTER, GColorLightGray);
  if (s_any) draw_card(ctx); else draw_none(ctx);
}

static void changed(void) {
  next();
  layer_mark_dirty(s_canvas);
}

static void middle(ClickRecognizerRef r, void *ctx) {
  if (!s_any) return;
  if (s_open) s_more = !s_more;
  s_open = true;
  layer_mark_dirty(s_canvas);
}

static void answer(const char *rating) {
  if (!s_any || !s_open) return;
  grades_add(&s_card, rating, now_ms() - s_since);
  s_done++;
  s_open = s_more = s_any = false;
  changed();
}
static void top(ClickRecognizerRef r, void *ctx) { answer(s_more ? "easy" : "good"); }
static void bottom(ClickRecognizerRef r, void *ctx) { answer(s_more ? "hard" : "again"); }

static void clicks(void *ctx) {
  window_single_click_subscribe(BUTTON_ID_SELECT, middle);
  window_single_click_subscribe(BUTTON_ID_UP, top);
  window_single_click_subscribe(BUTTON_ID_DOWN, bottom);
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
  app_message_open(SLOT_COUNT * (SLOT_LEN + 8) + LARGE_LEN + 8, 96);
  tick_timer_service_subscribe(MINUTE_UNIT, minute);
  connection_service_subscribe((ConnectionHandlers){ .pebble_app_connection_handler = connection });
  app_event_loop();
  layer_destroy(s_canvas);
  window_destroy(s_window);
}
