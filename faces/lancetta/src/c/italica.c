#include "styles.h"
#include "core/data.h"
#include "core/paint.h"

// Ora italica: Italian hours, the way clocks there once counted, from one sunset to the next. The ring has the 24 of
// them, XXIV (sunset) at the bottom, the night dark; the sun points at the hour. The middle has clock time, and how long
// until the light goes, or comes back.
#define INK GColorBulgarianRose
#define NIGHT GColorOxfordBlue
#define RING (109 * PX)     // the numerals' centres
#define INSIDE 88           // the ring's inner edge, px
#define DAY (24 * 3600)

static const Glyphs *s_numeral;

static void init(void) { s_numeral = glyphs_load(RESOURCE_ID_NUMERAL); }

static int32_t angle(int32_t since_sunset) { return DEG(180) + (int32_t)((int64_t)TRIG_MAX_ANGLE * since_sunset / DAY); }

static void ring(GContext *ctx, int32_t night) {
  static const char *const kNumerals[] = { "III", "VI", "IX", "XII", "XV", "XVIII", "XXI" };
  if (night) paint_arc(ctx, MIDDLE, (131 + INSIDE) * PX / 2, angle(0), angle(night), (131 - INSIDE) * PX, NIGHT);
  paint_arc(ctx, MIDDLE, INSIDE * PX, 0, TRIG_MAX_ANGLE, 2 * PX, INK);
  for (int h = 1; h < 24; h++) {
    int32_t a = angle(h * 3600);
    GColor color = h * 3600 <= night ? GColorWhite : INK;
    Pt at = paint_polar(MIDDLE, RING, a);
    bool low = h < 6 || h > 18; // upright on the lower half
    if (h % 3 == 0) glyphs_turned(ctx, s_numeral, kNumerals[h / 3 - 1], at, low ? a + DEG(180) : a, color);
    else if (h != 1 && h != 17 && h != 19 && h != 23) paint_disc(ctx, at, 42, color); // clear of the wide numerals
  }
  graphics_context_set_fill_color(ctx, INK);
  graphics_fill_rect(ctx, GRect(94, 226, 72, 27), 6, GCornersAll);
  glyphs_draw(ctx, s_numeral, "XXIV", 130, 239, CENTER, GColorWhite);
}

static void sun(GContext *ctx, int32_t a) {
  static const Pt point[] = { PT(-9, -74), PT(9, -74), PT(0, -90) };
  Pt rays[32], c = paint_polar(MIDDLE, 67 * PX, a);
  paint_shape(ctx, point, 3, MIDDLE, a, INK, 0, INK);
  for (int i = 0; i < 32; i++) rays[i] = paint_polar(c, i % 2 ? 11 * PX : 17 * PX, TRIG_MAX_ANGLE * i / 32);
  paint_fill(ctx, rays, 32, INK);
  paint_disc(ctx, c, 8 * PX, GColorChromeYellow);
}

static void draw(GContext *ctx, const State *st) {
  Sun s = data_sun(st->now);
  // Sunset to sunrise is the night, whether it's under way or over; where the sun doesn't set there's none to count from.
  bool day = s.last_rise > s.last_set, known = s.last_set && s.rise && s.set && s.rise - st->now < DAY && s.set - st->now < DAY;
  int32_t night = known ? (day ? s.last_rise : s.rise) - s.last_set : 0;
  char line[16];

  graphics_context_set_fill_color(ctx, GColorPastelYellow);
  graphics_fill_rect(ctx, GRect(0, 0, 260, 260), 0, GCornerNone);
  ring(ctx, night);
  text_clock(st->now, line, sizeof(line));
  text_draw(ctx, line, F_LECO_32, 130, 112, CENTER, INK);
  if (known) {
    int left = ((day ? s.set : s.rise) - st->now + 59) / 60;
    sun(ctx, angle(st->now - s.last_set));
    snprintf(line, sizeof(line), "%dh %02dm", left / 60, left % 60);
    text_draw(ctx, line, F_GOTHIC_28B, 130, 142, CENTER, INK);
    text_draw(ctx, day ? "di luce" : "all’alba", F_GOTHIC_24, 130, 166, CENTER, INK);
  } else {
    text_draw(ctx, "tramonto", F_GOTHIC_24, 130, 144, CENTER, INK);
    text_draw(ctx, "sconosciuto", F_GOTHIC_24, 130, 166, CENTER, INK);
  }
  // The spots go on the side of the middle the sun isn't.
  bool above = known && cos_lookup(angle(st->now - s.last_set)) < 0;
  int first = above ? 90 : 187, second = above ? 74 : 203;
  if (!app_icons(ctx, GPoint(130, above ? second - 10 : second - 5), 90)) spots_draw(ctx, st, OPT_SPOT_1, F_GOTHIC_18, 130, second, CENTER, text_room(second, F_GOTHIC_18, INSIDE - 6), INK);
  spots_draw(ctx, st, OPT_SPOT_2, F_GOTHIC_18, 130, first, CENTER, text_room(first, F_GOTHIC_18, INSIDE - 6), INK);
}

const Style kItalica = { init, draw };
