#include "core/app.h"
#include "core/data.h"
#include "core/glyphs.h"
#include "core/paint.h"
#include <stdlib.h>

// Runway: you're lined up on the one the wind favours, the hour left of it and the minute right, and the arrow at
// the edge is where the wind comes from. Under the time, what the wind has along the runway and across it, in the
// gusts if there are any; over the wearer's own crosswind limit (DATA, from the settings) that gets a solid block.
// Without a fresh report the arrow, the winds and the runway's number go away, as old wind is worse than none.
#define LEFT_X 56
#define RIGHT_X 204

static const Glyphs *s_number, *s_side;

static void init(void) {
  s_number = glyphs_load(RESOURCE_ID_NUMBER);
  s_side = glyphs_load(RESOURCE_ID_SIDE);
}

static void box(GContext *ctx, int x, int y, int w, int h, GColor color) {
  graphics_context_set_fill_color(ctx, color);
  graphics_fill_rect(ctx, GRect(x, y, w, h), 0, GCornerNone);
}

static void runway(GContext *ctx, const Report *r) {
  box(ctx, 98, 0, 64, 260, GColorDarkGray);
  box(ctx, 99, 0, 2, 260, GColorWhite);
  box(ctx, 159, 0, 2, 260, GColorWhite);
  for (int y = -10; y < 176; y += 40) box(ctx, 127, y, 6, 24, GColorWhite);
  for (int i = 0; i < 8; i++) {
    Pt at = PT(105 + i * 6.6, 236);
    Pt bar[] = { at, { at.x + 58, at.y }, { at.x + 58, at.y + 20 * PX }, { at.x, at.y + 20 * PX } };
    paint_fill(ctx, bar, 4, GColorWhite);
  }
  if (!r->fresh || !r->runway[0]) return;
  char number[sizeof(r->runway)];
  strcpy(number, r->runway);
  size_t digits = strspn(number, "0123456789");
  number[digits] = '\0';
  const char *side = r->runway + digits;
  glyphs_draw(ctx, s_number, number, 130, *side ? 196 : 206, CENTER, GColorWhite);
  glyphs_draw(ctx, s_side, side, 130, 221, CENTER, GColorWhite);
  static const Pt arrow[] = { PT(-13, -128), PT(13, -128), PT(0, -103) };
  int from = (r->wind_from - r->heading + 360) % 360;
  if (r->wind_from != VARIABLE) paint_shape(ctx, arrow, 3, MIDDLE, DEG(from), GColorVividCerulean, 40, GColorBlack);
}

static void wind(GContext *ctx, int x, int knots, const char *what, bool block) {
  char s[12];
  snprintf(s, sizeof(s), "%d KT", knots);
  if (block) {
    graphics_context_set_fill_color(ctx, GColorChromeYellow);
    graphics_fill_rect(ctx, GRect(x - 30, 159, 60, 25), 4, GCornersAll);
  }
  text_draw(ctx, s, F_GOTHIC_24B, x, 172, CENTER, block ? GColorBlack : GColorWhite);
  text_draw(ctx, what, F_GOTHIC_14B, x, 191, CENTER, GColorLightGray);
}

static void draw(GContext *ctx, const State *st) {
  Report r = data_report(st->now);
  char hour[4], minute[4], date[8], limit[4];
  text_hour(&st->t, hour, sizeof(hour));
  text_minute(&st->t, minute, sizeof(minute));
  text_date(&st->t, date, sizeof(date));

  runway(ctx, &r);
  text_draw(ctx, hour, F_LECO_60, 53, 130, CENTER, GColorWhite);
  text_draw(ctx, minute, F_LECO_60, 207, 130, CENTER, GColorWhite);
  text_draw(ctx, date, F_GOTHIC_18B, LEFT_X, 90, CENTER, GColorLightGray);
  app_problems(ctx, GPoint(RIGHT_X, 82));

  if (!r.fresh || r.wind < 0) {
    text_draw(ctx, "NO", F_GOTHIC_18B, 206, 170, CENTER, GColorLightGray);
    text_draw(ctx, "REPORT", F_GOTHIC_18B, 202, 188, CENTER, GColorLightGray);
  } else if (!r.runways) {
    wind(ctx, LEFT_X, r.wind, "WIND", false);
  } else {
    bool over = data_field(data_text(SLOT_DATA), 0, limit, sizeof(limit)) && r.cross > atoi(limit);
    wind(ctx, LEFT_X, r.head, "HEADWIND", false);
    wind(ctx, RIGHT_X, r.cross, "CROSSWIND", over);
  }
}

int main(void) { app_run(&(Face){ .init = init, .draw = draw }); }
