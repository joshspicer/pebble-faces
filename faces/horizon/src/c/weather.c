#include "weather.h"
#include "core/app.h"
#include "core/data.h"
#include <stdlib.h>
#include <string.h>

#define NAME "sky"
#define DRIFT 6        // px a cloud drifts to either side, in so many ms, and the next one the other way
#define DRIFTING 9000
#define FALL 60        // px rain falls in a second, snow a third of it
#define DROPS 26

// DATA: "sky", the first hour's unix time, a tab, '1' south of the equator, a tab, a digit for each hour's Weather, a tab, and a
// base-36 digit for its moon: 0 down, else 1 (rising) to 35 (setting).
SkyNow sky_now(time_t now) {
  SkyNow sky = { .weather = UNSAID, .moon = -1 };
  char s[60];
  const char *data = data_text(SLOT_DATA);
  if (strncmp(data, NAME, strlen(NAME)) || !data_field(data, 1, s, sizeof(s))) return sky;
  sky.south = s[0] == '1';
  int hour = (now - strtol(data + strlen(NAME), NULL, 10)) / 3600;
  if (hour < 0) return sky;
  if (data_field(data, 2, s, sizeof(s)) && hour < (int)strlen(s)) sky.weather = s[hour] - '0';
  if (data_field(data, 3, s, sizeof(s)) && hour < (int)strlen(s) && s[hour] != '0') {
    sky.moon = ((s[hour] <= '9' ? s[hour] - '0' : s[hour] - 'a' + 10) - 1) * 1000 / 34;
  }
  return sky;
}

// Numbers that look random but are the same all hour.
static int some(int n, int most) {
  uint32_t x = (uint32_t)n * 0x9e3779b1u;
  x ^= x >> 15;
  return x * 0x85ebca6bu / 65536 % most;
}

static void cloud(GContext *ctx, int32_t x, int32_t y, int size, GColor color, GColor under) {
  static const struct { int8_t x, y, rx, ry; } puffs[] = { { -15, 3, 12, 8 }, { 14, 3, 13, 8 }, { -5, -4, 11, 11 }, { 8, -2, 9, 9 }, { 0, 5, 18, 7 } };
  for (int pass = 0; pass < 2; pass++) { // the whole of it a little lower, then itself
    for (unsigned i = 0; i < ARRAY_LENGTH(puffs); i++) {
      Pt at = { x + puffs[i].x * size * PX / 100, y + (puffs[i].y + (pass ? 0 : 3)) * size * PX / 100 };
      paint_oval(ctx, at, puffs[i].rx * size * PX / 100, puffs[i].ry * size * PX / 100, 0, pass ? color : under);
    }
  }
}

static void falling(GContext *ctx, Weather w, int horizon, int seed, bool day, int ms) {
  int top = 34, deep = horizon - top + 6, down = FALL * ms / MOVE_FOR;
  if (w == SNOW) down /= 3;
  for (int i = 0; i < DROPS; i++) {
    int x = 20 + (i * 220 + some(seed + i, 200)) / DROPS, y = top + (some(seed + 90 + i, deep) + down) % deep;
    if (w == SNOW) paint_disc(ctx, PT(x, y), 28, GColorWhite);
    else paint_line(ctx, PT(x, y), PT(x - 3, y + 9), 26, day ? GColorDukeBlue : GColorPictonBlue);
  }
}

void weather_draw(GContext *ctx, Weather w, int horizon, bool day, time_t now, int ms) {
  static const uint8_t kClouds[] = { [UNSAID] = 0, [CLEAR] = 0, [FEW] = 1, [SOME] = 3, [OVERCAST] = 5, [FOG] = 0, [RAIN] = 5, [SNOW] = 5, [THUNDER] = 5 };
  int seed = now / 3600 * 7, n = kClouds[w];
  int32_t drift = w >= RAIN ? 0 : motion_wave(ms, DRIFTING, 0, DRIFT * PX); // or what falls is what moves
  bool wet = w >= RAIN;
  GColor color = !day ? GColorDarkGray : wet ? GColorLightGray : GColorWhite, under = !day ? GColorBlack : wet ? GColorDarkGray : GColorLightGray;
  if (wet) falling(ctx, w == THUNDER ? RAIN : w, horizon, seed, day, ms);
  if (w == THUNDER) {
    static const Pt bolt[] = { PT(4, 0), PT(-7, 18), PT(0, 18), PT(-5, 34), PT(9, 13), PT(2, 13), PT(8, 0) };
    paint_shape(ctx, bolt, ARRAY_LENGTH(bolt), PT(90 + some(seed, 80), 34), 0, GColorYellow, PX, GColorBlack);
  }
  for (int i = 0; i < n; i++) {
    int x = 130 + (2 * i - n + 1) * 180 / (2 * n) + some(seed + i, 30) - 15, low = horizon - 50 > 12 ? horizon - 50 : 12;
    int y = 22 + (w == FEW || w == SOME ? some(seed + 40 + i, low) : some(seed + 40 + i, 10));
    cloud(ctx, x * PX + (i % 2 ? -drift : drift), y * PX, 70 + some(seed + 60 + i, 40), color, under);
  }
  for (int i = 0; w == FOG && i < 4; i++) {
    int y = horizon - 8 - i * 11, x = 130 + some(seed + i, 60) - 30;
    int32_t by = i % 2 ? -drift : drift;
    paint_line(ctx, (Pt){ (x - 80 + i * 8) * PX + by, y * PX }, (Pt){ (x + 80 - i * 8) * PX + by, y * PX }, 5 * PX, day ? GColorWhite : GColorDarkGray);
  }
}
