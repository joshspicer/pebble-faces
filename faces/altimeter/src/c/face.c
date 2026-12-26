#include "core/app.h"
#include "core/data.h"
#include "core/glyphs.h"
#include "core/paint.h"

// Altimeter: an altimeter's hands and numerals telling the time, with the airport's altimeter setting in the window
// where the instrument has its own. The window crosses to the left while the hour hand is behind it, and fills with
// stripes, as the instrument's warning does, when there's no fresh report. The mark at the edge is the next event.
#define NUMERALS (93 * PX)
#define WINDOW GRect(146, 116, 64, 28)
#define ASIDE 96
#define HALF_DAY (12 * 3600)

static const Glyphs *s_dial;

static void init(void) { s_dial = glyphs_load(RESOURCE_ID_DIAL); }

static void hands(GContext *ctx, int32_t hour, int32_t minute) {
  static const Pt short_hand[] = { PT(-4, 18), PT(4, 18), PT(4, -26), PT(13, -40), PT(0, -72), PT(-13, -40), PT(-4, -26) };
  static const Pt long_hand[] = { PT(-4, 26), PT(4, 26), PT(4, -60), PT(2.2, -78), PT(2, -119), PT(-2, -119), PT(-2.2, -78), PT(-4, -60) };
  paint_shape(ctx, short_hand, ARRAY_LENGTH(short_hand), MIDDLE, hour, GColorWhite, 3 * PX, GColorBlack);
  paint_shape(ctx, long_hand, ARRAY_LENGTH(long_hand), MIDDLE, minute, GColorWhite, 3 * PX, GColorBlack);
  paint_disc(ctx, MIDDLE, 10 * PX, GColorBlack);
  paint_disc(ctx, MIDDLE, 8 * PX, GColorLightGray);
  paint_disc(ctx, MIDDLE, 3 * PX, GColorBlack);
}

static void fill(GContext *ctx, GRect r, int radius, GColor color) {
  graphics_context_set_fill_color(ctx, color);
  graphics_fill_rect(ctx, r, radius, radius ? GCornersAll : GCornerNone);
}

static void window(GContext *ctx, GRect r, const Report *report) {
  fill(ctx, grect_inset(r, GEdgeInsets(-4)), 6, GColorBlack);
  fill(ctx, grect_inset(r, GEdgeInsets(-1)), 4, GColorWhite);
  GRect in = grect_inset(r, GEdgeInsets(1));
  fill(ctx, in, 3, GColorBlack);
  if (report->fresh && report->altimeter[0]) {
    GPoint c = grect_center_point(&r);
    text_draw(ctx, report->altimeter, F_GOTHIC_24B, c.x, c.y, CENTER, GColorWhite);
    return;
  }
  for (int y = 0; y < in.size.h; y++) {
    for (int x = -y % 14; x < in.size.w; x += 14) { // 7 px stripes, a pixel over each row up
      int from = x < 0 ? 0 : x, to = x + 7 < in.size.w ? x + 7 : in.size.w;
      if (to > from) fill(ctx, GRect(in.origin.x + from, in.origin.y + y, to - from, 1), 0, GColorWhite);
    }
  }
}

static void draw(GContext *ctx, const State *st) {
  Report r = data_report(st->now);
  Event e;
  char s[8];
  int32_t hour = TRIG_MAX_ANGLE * (st->t.tm_hour % 12 * 60 + st->t.tm_min) / 720;

  paint_ticks(ctx, 60, 5, 0, 125 * PX, 118 * PX, 2 * PX, GColorLightGray);
  paint_ticks(ctx, 12, 0, 0, 125 * PX, 112 * PX, 5 * PX, GColorWhite);
  if (data_next_event(st->now, &e) && e.start - st->now < HALF_DAY) {
    static const Pt mark[] = { PT(-10, -129), PT(10, -129), PT(0, -110) };
    struct tm at = *localtime(&e.start);
    paint_shape(ctx, mark, 3, MIDDLE, TRIG_MAX_ANGLE * (at.tm_hour % 12 * 60 + at.tm_min) / 720, GColorChromeYellow, 40, GColorBlack);
  }
  hands(ctx, hour, MINUTE_ANGLE(st->t.tm_min));
  for (int i = 1; i <= 12; i++) {
    Pt at = paint_polar(MIDDLE, NUMERALS, DEG(i * 30));
    snprintf(s, sizeof(s), "%d", i);
    glyphs_keyed(ctx, s_dial, s, at.x / PX, at.y / PX, CENTER, GColorWhite);
  }
  text_date(&st->t, s, sizeof(s));
  text_keyed(ctx, s, F_GOTHIC_18B, 130, 176, CENTER, GColorLightGray);

  GRect at = WINDOW;
  int32_t from_three = hour - DEG(90);
  if (from_three > -DEG(26) && from_three < DEG(26)) at.origin.x -= ASIDE;
  window(ctx, at, &r);
  app_problems(ctx, GPoint(84, 168));
}

int main(void) { app_run(&(Face){ .init = init, .draw = draw }); }
