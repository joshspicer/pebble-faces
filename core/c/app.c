#include "app.h"
#include "still.h"
#include "data.h"
#include "glyphs.h"
#include "icons.h"
#include "large.h"
#include <string.h>

// A watchface gets no buttons and no touch (pebble.h; PebbleOS applib/touch_service.c), so a wrist gesture is the
// only way to ask it anything (accel_tap_service_subscribe).
_Static_assert(PBL_DISPLAY_WIDTH == 260 && PBL_DISPLAY_HEIGHT == 260, "the faces are drawn for Pebble Round 2 (gabbro)");
#define ASK_EVERY (10 * 60)
#define ASK_DUE (5 * 60)       // while the airport's next report is due
#define NUDGE_GAP 60           // flick or backlight nudges the phone at most once a minute
#define REPORT_DUE (62 * 60)
#define FLICKS 2                // that ask for more, if the face doesn't say
#define FLICK_GAP_MS(n) (3000 / (n)) // the next comes this soon: the more there are, the quicker
#define FRAME_MS 70
#define REST_MOST 700          // ms: frames are under a second apart (moving), and a slow one takes a while itself
#define LOW_PERCENT 20         // no movement on a battery this low

static const Face *s_face;
static Window *s_window;
static Layer *s_canvas;
static time_t s_asked, s_more_until;
static AppTimer *s_more_timer, *s_flick_timer, *s_frame_timer;
static int s_more, s_flicks;
static bool s_italian, s_lit;
static int s_rest;          // ms from this frame to the next
static int s_ms;            // how long it's been moving
static uint16_t s_frame_at; // the last frame's milliseconds into its second
static time_t s_lit_at;

static bool one_of(int styles) { return styles >> app_option(OPT_STYLE) & 1; }

// How long it's been moving, by the milliseconds alone, as those and the seconds don't turn over together: never with a battery this low, or if the wearer wants it still.
static int moving(void) {
  BatteryChargeState b = battery_state_service_peek();
  if (!s_lit || !one_of(s_face->moves) || app_option(OPT_STILL) || (b.charge_percent <= LOW_PERCENT && !b.is_plugged)) return 0;
  uint16_t at = time_ms(NULL, NULL);
  s_ms += (at + 1000 - s_frame_at) % 1000; // frames are always under a second apart
  s_frame_at = at;
  return s_ms;
}

static void redraw(void) {
  still_drop();
  layer_mark_dirty(s_canvas);
}

static void frame(void *ctx) {
  s_frame_timer = NULL;
  layer_mark_dirty(s_canvas);
}

// Each frame asks for the next once it's drawn, so there are only as many as it can keep up with, and none while it's covered.
static void update(Layer *layer, GContext *ctx) {
  time_t now = time(NULL);
  State st = { .now = now, .t = *localtime(&now), .more = s_more_until > now ? s_more : 0, .ms = moving(), .lit = s_lit_at };
  graphics_context_set_fill_color(ctx, GColorBlack);
  graphics_fill_rect(ctx, layer_get_bounds(layer), 0, GCornerNone);
  s_rest = s_face->frame;
  s_face->draw(ctx, &st);
  int left = s_rest - (time_ms(NULL, NULL) + 1000 - s_frame_at) % 1000; // drawing takes some of it
  if (st.ms && !s_frame_timer && !(st.ms >= MOVE_FOR && one_of(s_face->settles))) s_frame_timer = app_timer_register(left > FRAME_MS ? left : FRAME_MS, frame, NULL);
}

// Asks the phone for fresh data (core/js/phone.js), saying what it has of what's large.
static void ask(void) {
  DictionaryIterator *out;
  if (app_message_outbox_begin(&out) != APP_MSG_OK) return;
  dict_write_uint32(out, MESSAGE_KEY_REFRESH, large_id());
  if (app_message_outbox_send() == APP_MSG_OK) s_asked = time(NULL);
}

// Wakes the phone over Bluetooth on wrist flick or backlight, at most once a minute.
static void nudge(void) {
  if (time(NULL) - s_asked >= NUDGE_GAP) ask();
}

static int ask_every(time_t now) {
  if (s_face->ask_every) return s_face->ask_every(now);
  Report r = data_report(now);
  return r.known && now - r.at > REPORT_DUE ? ASK_DUE : ASK_EVERY;
}

static void tick(struct tm *t, TimeUnits changed) {
  time_t now = time(NULL);
  redraw();
  bool turn = !t->tm_min && s_face->turns && app_option(s_face->turns);
  if (turn || now - s_asked >= ask_every(now)) ask();
}

static void more_done(void *ctx) {
  s_more_timer = NULL;
  s_more_until = 0; // whatever the clock was set to meanwhile
  redraw();
}

static void flick_late(void *ctx) {
  s_flick_timer = NULL;
  s_flicks = 0;
}

static void flick(AccelAxisType axis, int32_t direction) {
  nudge();
  if (!s_face->more_for) return;
  int n = s_face->flicks ? s_face->flicks : FLICKS;
  if (s_flick_timer) app_timer_cancel(s_flick_timer);
  s_flick_timer = NULL;
  if (++s_flicks < n) {
    s_flick_timer = app_timer_register(FLICK_GAP_MS(n), flick_late, NULL);
    return;
  }
  s_flicks = 0;
  if (s_more_timer) app_timer_cancel(s_more_timer);
  s_more = s_more_until > time(NULL) ? s_more + 1 : 1;
  s_more_until = time(NULL) + s_face->more_for;
  s_more_timer = app_timer_register(s_face->more_for * 1000 + 100, more_done, NULL);
  redraw();
}

void app_rest(int ms) {
  if (ms > s_rest) s_rest = ms < REST_MOST ? ms : REST_MOST;
}

// It moves for as long as the light is on, and then it's still; lighting the watch also nudges the phone.
static void light(bool on) {
  s_lit = on;
  if (on) nudge();
  if (!s_face->moves) return;
  s_ms = 1;
  s_frame_at = time_ms(NULL, NULL);
  s_lit_at = time(NULL);
  if (s_frame_timer) app_timer_cancel(s_frame_timer);
  s_frame_timer = NULL;
  redraw();
}

static void inbox(DictionaryIterator *iter, void *ctx) {
  int style = app_option(OPT_STYLE);
  bool any = data_receive(iter);
  if (!large_receive(iter) && !any) return;
  if (app_option(OPT_STYLE) != style) { // another style's fonts take the place of this one's
    glyphs_unload();
    if (s_face->init) s_face->init();
  }
  redraw();
}

static void connection(bool connected) {
  redraw();
  if (connected) ask();
}

static void battery(BatteryChargeState state) { redraw(); }

int app_option(int i) {
  const char *set = data_text(SLOT_OPTIONS);
  return (i < (int)strcspn(set, "\t") ? set : s_face->options)[i] - '0';
}

int app_default(int i) { return s_face->options[i] - '0'; }

bool app_italian(void) { return s_italian; }
void app_set_italian(bool italian) { s_italian = italian; }

#define ICONS_GAP 7 // between two, as icons.c has them

static void icon_counts(int counts[ICON_COUNT]) {
  if (app_option(OPT_ICONS) == ICONS_OFF) return;
  icons_watch(time(NULL), counts);
  if (app_option(OPT_ICONS) == ICONS_PROBLEMS) counts[ICON_QUIET] = counts[ICON_ALARM] = counts[ICON_CHARGING] = 0;
}

int app_icons_width(int room) {
  int counts[ICON_COUNT] = { 0 }, w = -ICONS_GAP;
  icon_counts(counts);
  for (int i = 0; i < ICON_COUNT; i++) if (counts[i] && w + ICONS_GAP + ICONS_H <= room) w += ICONS_GAP + ICONS_H;
  return w > 0 ? w : 0;
}

bool app_icons(GContext *ctx, GPoint top, int room) {
  int counts[ICON_COUNT] = { 0 };
  icon_counts(counts);
  return icons_draw(ctx, top, room, GColorWhite, counts).size.w > 0;
}

void app_run(const Face *face) {
  s_face = face;
  s_italian = face->italian;
  data_load();
  large_load();
  if (face->init) face->init();
  s_window = window_create();
  window_set_background_color(s_window, GColorBlack);
  window_stack_push(s_window, true);
  Layer *root = window_get_root_layer(s_window);
  s_canvas = layer_create(layer_get_bounds(root));
  layer_set_update_proc(s_canvas, update);
  layer_add_child(root, s_canvas);

  app_message_register_inbox_received(inbox);
  app_message_open(SLOT_COUNT * (SLOT_LEN + 8) + LARGE_LEN + 8, 64);
  tick_timer_service_subscribe(MINUTE_UNIT, tick);
  connection_service_subscribe((ConnectionHandlers){ .pebble_app_connection_handler = connection });
  battery_state_service_subscribe(battery);
  s_asked = time(NULL); // the phone side sends everything as it starts
  accel_tap_service_subscribe(flick);
  backlight_service_subscribe(light);
  if (face->moves) light(light_is_on());

  app_event_loop();

  tick_timer_service_unsubscribe();
  connection_service_unsubscribe();
  battery_state_service_unsubscribe();
  accel_tap_service_unsubscribe();
  backlight_service_unsubscribe();
  layer_destroy(s_canvas);
  window_destroy(s_window);
  glyphs_unload();
}
