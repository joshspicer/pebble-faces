#include "app.h"
#include "data.h"
#include "glyphs.h"
#include "icons.h"
#include "large.h"
#include <string.h>

// A watchface gets no buttons and no touch (pebble.h; PebbleOS applib/touch_service.c), so a wrist gesture is the
// only way to ask it anything (accel_tap_service_subscribe).
_Static_assert(PBL_DISPLAY_WIDTH == 260 && PBL_DISPLAY_HEIGHT == 260, "the faces are drawn for Pebble Round 2 (gabbro)");
#define ASK_EVERY (30 * 60)
#define ASK_DUE (5 * 60)       // while the airport's next report is due
#define REPORT_DUE (62 * 60)
#define FLICKS 2                // that ask for more, if the face doesn't say
#define FLICK_GAP_MS(n) (3000 / (n)) // the next comes this soon: the more there are, the quicker
#define FRAME_MS 70
#define LOW_PERCENT 20         // no movement on a battery this low

static const Face *s_face;
static Window *s_window;
static Layer *s_canvas;
static time_t s_asked, s_more_until;
static AppTimer *s_more_timer, *s_flick_timer, *s_frame_timer;
static int s_ms, s_more, s_flicks;
static bool s_italian;
static uint16_t s_frame_at; // the last frame's milliseconds into its second

static void update(Layer *layer, GContext *ctx) {
  time_t now = time(NULL);
  State st = { .now = now, .t = *localtime(&now), .more = s_more_until > now ? s_more : 0, .ms = s_ms };
  graphics_context_set_fill_color(ctx, GColorBlack);
  graphics_fill_rect(ctx, layer_get_bounds(layer), 0, GCornerNone);
  s_face->draw(ctx, &st);
}

static void redraw(void) { layer_mark_dirty(s_canvas); }

// Asks the phone for fresh data (core/js/phone.js), saying what it has of what's large.
static void ask(void) {
  DictionaryIterator *out;
  if (app_message_outbox_begin(&out) != APP_MSG_OK) return;
  dict_write_uint32(out, MESSAGE_KEY_REFRESH, large_id());
  if (app_message_outbox_send() == APP_MSG_OK) s_asked = time(NULL);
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

// The light comes on as the wrist is raised: a second of movement, then still. The minute's redraws don't move anything.
static void frame(void *ctx) {
  s_frame_timer = NULL;
  uint16_t at = time_ms(NULL, NULL);
  s_ms += (at + 1000 - s_frame_at) % 1000; // as long as frames really take, always under a second
  s_frame_at = at;
  if (s_ms >= MOVE_FOR) s_ms = 0;
  if (s_ms) s_frame_timer = app_timer_register(FRAME_MS, frame, NULL);
  redraw();
}

static void light(bool on) {
  BatteryChargeState b = battery_state_service_peek();
  if (!on || s_frame_timer || !(s_face->moves >> app_option(OPT_STYLE) & 1) || app_option(OPT_STILL) || quiet_time_is_active() || (b.charge_percent <= LOW_PERCENT && !b.is_plugged)) return;
  s_ms = 1;
  s_frame_at = time_ms(NULL, NULL);
  s_frame_timer = app_timer_register(FRAME_MS, frame, NULL);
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
  if (face->more_for) accel_tap_service_subscribe(flick);
  if (face->moves) backlight_service_subscribe(light);
  s_asked = time(NULL); // the phone side sends everything as it starts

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
