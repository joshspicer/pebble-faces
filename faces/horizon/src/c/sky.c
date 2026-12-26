#include "styles.h"

// Sky: the sky as it is now, the sun crossing it from sunrise to sunset as the earth turns under it, once round a day with
// solar noon at the top. The horizon sits lower in summer, when more of the day is above it.
#define ORBIT (100 * PX)
#define DAY (24 * 3600)
#define TIME_MOST 150       // the time's middle no lower than this, so the lines under it fit

static const uint8_t kHeights[] = { 10, 24, 42, 66 }; // the bands' tops above the horizon; the last goes to the edge
typedef enum { HIGH, LOW, GLOW, DUSK, NIGHT } Light;
static const GColor8 kBands[][5] = {
  [HIGH] = { { GColorCelesteARGB8 }, { GColorPictonBlueARGB8 }, { GColorPictonBlueARGB8 }, { GColorVividCeruleanARGB8 }, { GColorBlueMoonARGB8 } },
  [LOW] = { { GColorPastelYellowARGB8 }, { GColorCelesteARGB8 }, { GColorPictonBlueARGB8 }, { GColorVividCeruleanARGB8 }, { GColorCobaltBlueARGB8 } },
  [GLOW] = { { GColorChromeYellowARGB8 }, { GColorRajahARGB8 }, { GColorSunsetOrangeARGB8 }, { GColorPurpureusARGB8 }, { GColorLibertyARGB8 } },
  [DUSK] = { { GColorSunsetOrangeARGB8 }, { GColorRoseValeARGB8 }, { GColorLibertyARGB8 }, { GColorDukeBlueARGB8 }, { GColorOxfordBlueARGB8 } },
  [NIGHT] = { { GColorCobaltBlueARGB8 }, { GColorDukeBlueARGB8 }, { GColorOxfordBlueARGB8 }, { GColorOxfordBlueARGB8 }, { GColorBlackARGB8 } },
};
// x, how far down the sky in thousandths, and whether it's a big one.
static const struct { int16_t x, down; bool big; } kStars[] = {
  { 62, 544, 0 }, { 238, 474, 1 }, { 67, 234, 1 }, { 122, 836, 0 }, { 103, 861, 0 }, { 165, 868, 1 }, { 101, 115, 0 }, { 41, 957, 0 },
  { 123, 719, 0 }, { 186, 921, 0 }, { 189, 577, 0 }, { 129, 258, 1 }, { 113, 627, 0 }, { 109, 433, 1 }, { 91, 585, 1 }, { 60, 337, 0 },
  { 223, 891, 1 }, { 181, 699, 0 }, { 27, 756, 1 }, { 216, 574, 0 }, { 32, 582, 1 }, { 160, 120, 0 } };

static void fill(GContext *ctx, int y0, int y1, GColor color) {
  graphics_context_set_fill_color(ctx, color);
  graphics_fill_rect(ctx, GRect(0, y0, 260, y1 - y0), 0, GCornerNone);
}

// The sunrise and sunset of the day it is, or of the nearer one at night; false if they aren't known.
static bool day(time_t now, const Sun *s, time_t *rise, time_t *set) {
  bool up = s->last_rise > s->last_set, before = !up && s->rise - now < now - s->last_set;
  *rise = before ? s->rise : s->last_rise;
  *set = up || before ? s->set : s->last_set;
  return *rise && *set && *rise < *set && *set - *rise < DAY;
}

static void draw(GContext *ctx, const State *st) {
  static const Pt hills[] = { PT(0, -4), PT(18, -12), PT(34, -7), PT(52, -19), PT(66, -11), PT(84, -24), PT(100, -14), PT(118, -20), PT(134, -9),
                              PT(152, -16), PT(170, -7), PT(196, -12), PT(222, -4), PT(260, -8), PT(260, 200), PT(0, 200) };
  Sun s = data_sun(st->now);
  time_t rise, set;
  bool known = day(st->now, &s, &rise, &set);
  int horizon = 85 * PX; // a winter's, for when it isn't known
  Light light = NIGHT;
  if (known) {
    time_t noon = rise + (set - rise) / 2;
    horizon = paint_polar(MIDDLE, ORBIT, (int32_t)((int64_t)TRIG_MAX_ANGLE * (set - noon) / DAY)).y;
    Pt sun = paint_polar(MIDDLE, ORBIT, (int32_t)((int64_t)TRIG_MAX_ANGLE * (st->now - noon) / DAY));
    int up = (horizon - sun.y) / PX;
    light = up > 45 ? HIGH : up > 12 ? LOW : up > -14 ? GLOW : up > -40 ? DUSK : NIGHT;
    int y = horizon / PX;
    fill(ctx, 0, y, kBands[light][4]);
    for (int i = ARRAY_LENGTH(kHeights) - 1; i >= 0; i--) fill(ctx, y - kHeights[i], y + 2, kBands[light][i]);
    for (unsigned i = 0; up < -20 && i < ARRAY_LENGTH(kStars); i++) {
      paint_disc(ctx, PT(kStars[i].x, kStars[i].down * (y - 26) / 1000), kStars[i].big ? 26 : 17, GColorWhite);
    }
    if (up > -14) {
      paint_disc(ctx, sun, 15 * PX, GColorBlack);
      paint_disc(ctx, sun, 13 * PX, GColorYellow);
    }
  }
  paint_shape(ctx, hills, ARRAY_LENGTH(hills), (Pt){ 0, horizon }, 0, GColorBlack, 0, GColorBlack);

  char line[20], clock[8];
  int y = horizon / PX + 44 < TIME_MOST ? horizon / PX + 44 : TIME_MOST;
  if (y < 128) y = 128;
  text_clock(st->now, clock, sizeof(clock));
  text_keyed(ctx, clock, F_LECO_60, 130, y, CENTER, GColorWhite, GColorBlack);
  bool up = known && s.last_rise > s.last_set;
  if (known && (up ? s.set : s.rise)) {
    text_clock(up ? s.set : s.rise, clock, sizeof(clock));
    snprintf(line, sizeof(line), "%s %s", up ? "SUNSET" : "SUNRISE", clock);
    text_keyed(ctx, line, F_GOTHIC_24B, 130, y + 43, CENTER, GColorWhite, GColorBlack);
  }
  // The event under the sun, the date under that.
  spots_draw(ctx, st, OPT_SPOT_2, F_GOTHIC_18, 130, y + 66, CENTER, 164, GColorLightGray);
  if (!app_icons(ctx, GPoint(130, y + 78), 80)) spots_draw(ctx, st, OPT_SPOT_1, F_GOTHIC_18B, 130, y + 86, CENTER, 110, GColorLightGray);
}

const Style kSky = { NULL, draw };
