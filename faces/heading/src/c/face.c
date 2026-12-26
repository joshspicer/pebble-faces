#include "core/app.h"
#include "core/data.h"
#include "core/glyphs.h"
#include "core/paint.h"
#include "core/plane.h"

// Heading: a heading indicator whose card is the 12 hours, turning so that now is always under the mark at the top.
// The bug on its edge is the next event, coming round to the top as it nears.
#define HALF_DAY (12 * 3600)

static const Glyphs *s_dial;

static void init(void) { s_dial = glyphs_load(RESOURCE_ID_DIAL); }

static int32_t angle(const struct tm *t) { return TRIG_MAX_ANGLE * (t->tm_hour % 12 * 60 + t->tm_min) / 720; }

static void draw(GContext *ctx, const State *st) {
  static const Pt bug[] = { PT(-13, -128), PT(-5, -128), PT(0, -121), PT(5, -128), PT(13, -128), PT(13, -115), PT(-13, -115) };
  static const Pt mark[] = { PT(-12, -130), PT(12, -130), PT(0, -106) };
  int32_t now = angle(&st->t);
  char s[8];
  Event e;

  paint_ticks(ctx, 72, 6, -now, 112 * PX, 104 * PX, 2 * PX, GColorLightGray);
  paint_ticks(ctx, 12, 0, -now, 112 * PX, 97 * PX, 4 * PX, GColorWhite);
  if (data_next_event(st->now, &e) && e.start - st->now < HALF_DAY) {
    struct tm at = *localtime(&e.start);
    paint_shape(ctx, bug, ARRAY_LENGTH(bug), MIDDLE, angle(&at) - now, GColorChromeYellow, 0, GColorBlack);
  }
  paint_shape(ctx, mark, 3, MIDDLE, 0, GColorWhite, 40, GColorBlack);
  plane_draw(ctx, PT(130, 110), 0, 105, 0, GColorWhite);
  for (int i = 1; i <= 12; i++) {
    int32_t a = DEG(i * 30) - now;
    snprintf(s, sizeof(s), "%d", i);
    glyphs_turned(ctx, s_dial, s, paint_polar(MIDDLE, 80 * PX, a), a, GColorWhite);
  }
  text_clock(st->now, s, sizeof(s));
  text_draw(ctx, s, F_LECO_32, 130, 161, CENTER, GColorWhite);
  app_problems(ctx, GPoint(130, 177));
}

int main(void) { app_run(&(Face){ .init = init, .draw = draw }); }
