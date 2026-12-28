#include "styles.h"
#include "moon.h"
#include "weather.h"

// Sky: the sky as it is now, the sun crossing it from sunrise to sunset as the earth turns under it, once round a day with
// solar noon at the top. The horizon sits lower in summer, when more of the day is above it.
// The weather is the hour's, and by night the moon is as far across as it is, and as full.
#define ORBIT (100 * PX)
#define PASSING 7000        // ms from one that passes to the next, and it takes a bird so many, or a star
#define BIRD_FOR 2600
#define STAR_FOR 500
#define DAY (24 * 3600)
#define TIME_MOST 150       // the time's middle no lower than this, so the lines under it fit

static const uint8_t kHeights[] = { 10, 24, 42, 66 }; // the bands' tops above the horizon; the last goes to the edge
typedef enum { HIGH, LOW, GLOW, DUSK, NIGHT, GREY } Light;
static const GColor8 kBands[][5] = {
  [HIGH] = { { GColorCelesteARGB8 }, { GColorPictonBlueARGB8 }, { GColorPictonBlueARGB8 }, { GColorVividCeruleanARGB8 }, { GColorBlueMoonARGB8 } },
  [LOW] = { { GColorPastelYellowARGB8 }, { GColorCelesteARGB8 }, { GColorPictonBlueARGB8 }, { GColorVividCeruleanARGB8 }, { GColorCobaltBlueARGB8 } },
  [GLOW] = { { GColorChromeYellowARGB8 }, { GColorRajahARGB8 }, { GColorSunsetOrangeARGB8 }, { GColorPurpureusARGB8 }, { GColorLibertyARGB8 } },
  [DUSK] = { { GColorSunsetOrangeARGB8 }, { GColorRoseValeARGB8 }, { GColorLibertyARGB8 }, { GColorDukeBlueARGB8 }, { GColorOxfordBlueARGB8 } },
  [NIGHT] = { { GColorCobaltBlueARGB8 }, { GColorDukeBlueARGB8 }, { GColorOxfordBlueARGB8 }, { GColorOxfordBlueARGB8 }, { GColorBlackARGB8 } },
  [GREY] = { { GColorWhiteARGB8 }, { GColorCelesteARGB8 }, { GColorCadetBlueARGB8 }, { GColorCadetBlueARGB8 }, { GColorCadetBlueARGB8 } },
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

// Something passes on a clear day or night, and again every so often, not always as high: a bird, or a shooting star.
static void passing(GContext *ctx, int horizon, bool day, int since) {
  int times, along = motion_pass(since, PASSING, day ? BIRD_FOR : STAR_FOR, &times), lower = times % 3 * 9;
  if (!along) return;
  if (day) {
    int x = 284 * along / 1000 - 12, y = horizon / 2 + lower - 9 * (times > 0) + 6 * sin_lookup(TRIG_MAX_ANGLE * along / 1000) / TRIG_MAX_RATIO, wing = since / 180 % 2 ? 5 : -3;
    paint_line(ctx, PT(x - 9, y - wing), PT(x, y), 34, GColorBlack);
    paint_line(ctx, PT(x + 9, y - wing), PT(x, y), 34, GColorBlack);
  } else {
    int x = 40 + 85 * along / 1000, y = 22 + lower + horizon * along / 4000;
    paint_line(ctx, PT(x - 26, y - 7), PT(x, y), 20, GColorLightGray);
    paint_disc(ctx, PT(x, y), 34, GColorWhite);
  }
}

static void draw(GContext *ctx, const State *st) {
  static const Pt hills[] = { PT(0, -4), PT(18, -12), PT(34, -7), PT(52, -19), PT(66, -11), PT(84, -24), PT(100, -14), PT(118, -20), PT(134, -9),
                              PT(152, -16), PT(170, -7), PT(196, -12), PT(222, -4), PT(260, -8), PT(260, 200), PT(0, 200) };
  Sun s = data_sun(st->now);
  time_t rise, set;
  bool known = day(st->now, &s, &rise, &set);
  int horizon = 85 * PX; // a winter's, for when it isn't known
  Light light = NIGHT;
  SkyNow now = sky_now(st->now);
  Weather weather = now.weather;
  if (known) {
    time_t noon = rise + (set - rise) / 2;
    horizon = paint_polar(MIDDLE, ORBIT, (int32_t)((int64_t)TRIG_MAX_ANGLE * (set - noon) / DAY)).y;
    Pt sun = paint_polar(MIDDLE, ORBIT, (int32_t)((int64_t)TRIG_MAX_ANGLE * (st->now - noon) / DAY));
    int up = (horizon - sun.y) / PX;
    light = up > 45 ? HIGH : up > 12 ? LOW : up > -14 ? GLOW : up > -40 ? DUSK : NIGHT;
    int y = horizon / PX;
    const GColor8 *bands = kBands[light <= LOW && weather_grey(weather) ? GREY : light];
    fill(ctx, 0, y, bands[4]);
    for (int i = ARRAY_LENGTH(kHeights) - 1; i >= 0; i--) fill(ctx, y - kHeights[i], y + 2, bands[i]);
    for (unsigned i = 0; up < -20 && !weather_grey(weather) && i < ARRAY_LENGTH(kStars); i++) {
      paint_disc(ctx, PT(kStars[i].x, kStars[i].down * (y - 26) / 1000), kStars[i].big ? 26 : 17, GColorWhite);
    }
    if (up > -14) {
      paint_disc(ctx, sun, 15 * PX, GColorBlack);
      paint_disc(ctx, sun, 13 * PX, weather_grey(weather) ? GColorPastelYellow : GColorYellow);
    } else if (now.moon >= 0) { // from one side of the horizon to the other, whatever the length of its night
      int32_t half = (int64_t)TRIG_MAX_ANGLE * (set - noon) / DAY;
      moon_draw(ctx, paint_polar(MIDDLE, ORBIT, half * (2 * now.moon - 1000) / 1000), 12 * PX, moon_phase(st->now), now.south);
    }
    weather_draw(ctx, weather, y, light < DUSK, st->now, st->ms);
    if (st->ms && weather <= CLEAR) passing(ctx, y, light < DUSK, st->ms);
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
  spots_draw(ctx, st, OPT_SPOT_2, F_GOTHIC_18, 130, y + 66, CENTER, text_room(y + 66, F_GOTHIC_18, SCREEN_R), GColorLightGray);
  if (!app_icons(ctx, GPoint(130, y + 78), 80)) spots_draw(ctx, st, OPT_SPOT_1, F_GOTHIC_18B, 130, y + 86, CENTER, text_room(y + 86, F_GOTHIC_18B, SCREEN_R), GColorLightGray);
}

const Style kSky = { NULL, draw };
