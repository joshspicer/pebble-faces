#include "app.h"
#include "data.h"
#include "glyphs.h"
#include "icons.h"

// A watchface gets no buttons and no touch (pebble.h; PebbleOS applib/touch_service.c), so a wrist gesture is the
// only way to ask it anything (accel_tap_service_subscribe).
_Static_assert(PBL_DISPLAY_WIDTH == 260 && PBL_DISPLAY_HEIGHT == 260, "the faces are drawn for Pebble Round 2 (gabbro)");
#define ASK_EVERY (30 * 60)
#define ASK_DUE (5 * 60)       // while the airport's next report is due
#define REPORT_DUE (62 * 60)
#define FLICKS_WITHIN_MS 1500
#define ICONS_ROOM 60

static const Face *s_face;
static Window *s_window;
static Layer *s_canvas;
static time_t s_asked, s_more_until;
static AppTimer *s_more_timer, *s_flick_timer;

static void update(Layer *layer, GContext *ctx) {
  time_t now = time(NULL);
  State st = { .now = now, .t = *localtime(&now), .more = s_more_until > now };
  graphics_context_set_fill_color(ctx, GColorBlack);
  graphics_fill_rect(ctx, layer_get_bounds(layer), 0, GCornerNone);
  s_face->draw(ctx, &st);
}

static void redraw(void) { layer_mark_dirty(s_canvas); }

// Asks the phone for fresh data (core/js/phone.js).
static void ask(void) {
  DictionaryIterator *out;
  if (s_face->alone || app_message_outbox_begin(&out) != APP_MSG_OK) return;
  dict_write_uint8(out, MESSAGE_KEY_REFRESH, 1);
  if (app_message_outbox_send() == APP_MSG_OK) s_asked = time(NULL);
}

static void tick(struct tm *t, TimeUnits changed) {
  time_t now = time(NULL);
  Report r = data_report(now);
  redraw();
  if (now - s_asked >= (r.known && now - r.at > REPORT_DUE ? ASK_DUE : ASK_EVERY)) ask();
}

static void more_done(void *ctx) { s_more_timer = NULL; redraw(); }
static void flick_late(void *ctx) { s_flick_timer = NULL; }

static void flick(AccelAxisType axis, int32_t direction) {
  if (!s_flick_timer) {
    s_flick_timer = app_timer_register(FLICKS_WITHIN_MS, flick_late, NULL);
    return;
  }
  app_timer_cancel(s_flick_timer);
  s_flick_timer = NULL;
  if (s_more_timer) app_timer_cancel(s_more_timer);
  s_more_until = time(NULL) + s_face->more_for;
  s_more_timer = app_timer_register(s_face->more_for * 1000 + 100, more_done, NULL);
  redraw();
}

static void inbox(DictionaryIterator *iter, void *ctx) { if (data_receive(iter)) redraw(); }

static void connection(bool connected) {
  redraw();
  if (connected) ask();
}

static void battery(BatteryChargeState state) { redraw(); }

void app_problems(GContext *ctx, GPoint top) {
  int all[ICON_COUNT] = { 0 }, shown[ICON_COUNT] = { 0 };
  icons_watch(time(NULL), all);
  shown[ICON_WATCH_LOW] = all[ICON_WATCH_LOW];
  shown[ICON_NO_PHONE] = all[ICON_NO_PHONE] && !s_face->alone;
  icons_draw(ctx, top, ICONS_ROOM, GColorWhite, shown);
}

void app_run(const Face *face) {
  s_face = face;
  data_load();
  if (face->init) face->init();
  s_window = window_create();
  window_set_background_color(s_window, GColorBlack);
  window_stack_push(s_window, true);
  Layer *root = window_get_root_layer(s_window);
  s_canvas = layer_create(layer_get_bounds(root));
  layer_set_update_proc(s_canvas, update);
  layer_add_child(root, s_canvas);

  if (!face->alone) {
    app_message_register_inbox_received(inbox);
    app_message_open(SLOT_COUNT * (SLOT_LEN + 8), 64);
  }
  tick_timer_service_subscribe(MINUTE_UNIT, tick);
  connection_service_subscribe((ConnectionHandlers){ .pebble_app_connection_handler = connection });
  battery_state_service_subscribe(battery);
  if (face->more_for) accel_tap_service_subscribe(flick);
  s_asked = time(NULL); // the phone side sends everything as it starts

  app_event_loop();

  tick_timer_service_unsubscribe();
  connection_service_unsubscribe();
  battery_state_service_unsubscribe();
  accel_tap_service_unsubscribe();
  layer_destroy(s_canvas);
  window_destroy(s_window);
  glyphs_unload();
}
