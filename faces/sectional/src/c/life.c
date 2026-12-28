#include "life.h"
#include "core/data.h"
#include "core/plane.h"
#include <stdlib.h>

#define DAY (24 * 3600)
#define AGE_STEP (5 * 60)       // how old a report is comes in these (src/pkjs/sky.js)
#define SEEN (118 * PX)         // from the middle of the screen: what's further off doesn't show

// A ripple is a crest that rises, goes this far with the wind, and is gone, in from SLOW to QUICK ms by how strong the wind is.
#define DRIFT (12 * PX)
#define CREST (9 * PX)
#define CREST_WIDE DEG(34)
#define SLOW 5200
#define QUICK 1800
#define MS_PER_KNOT 110
#define APART_MS 977

#define FERRY_SPEED (6 * PX)    // units a second
#define FERRY_WAITS 3           // seconds at each end

// Airport beacons flash 24 to 30 times a minute, white and green in turn at a land airport (AIM 2-1-9).
#define FLASH_EVERY 2300        // ms
#define FLASHES_APART 1370      // between one airport's and the next's
#define FLASH (9 * PX)

#define PLANE_EVERY 16000       // ms from one plane to the next
#define PLANE_SPEED (24 * PX)   // units a second
#define OUTSIDE (142 * PX)      // from the middle of the screen: where it comes in
#define ROLLOUT (7 * PX)        // along the runway, in this many ms
#define ROLL_FOR 1500
#define PLANE_FAR 42            // plane_draw's sizes, out there and as it lands
#define PLANE_NEAR 22

static bool fresh(char age, time_t at, time_t now) {
  int steps = age >= '0' && age <= '9' ? age - '0' : age >= 'a' && age <= 'z' ? age - 'a' + 10 : -1;
  return steps >= 0 && now - at + steps * AGE_STEP < REPORT_FOR;
}

Weather life_weather(const char *wind, const char *airports, time_t at, time_t now) {
  Weather w = { .sky = "" };
  int n = 0;
  for (const char *a = airports; a[0] && a[1] && n < (int)sizeof(w.sky) - 1; a += 2) w.sky[n++] = fresh(a[1], at, now) ? a[0] : '-';
  if (strlen(wind) == 6 && fresh(wind[5], at, now)) {
    char from[4] = { wind[0], wind[1], wind[2] }, knots[3] = { wind[3], wind[4] };
    w.wind_from = atoi(from);
    w.wind = atoi(knots);
  }
  return w;
}

bool life_night(time_t now) {
  Sun s = data_sun(now), then = s;
  while (!then.rise && !then.set && (then.last_rise || then.last_set)) then = data_sun(now -= DAY);
  if (then.last_rise || then.last_set) s = then; // where the sun doesn't rise or set there's no such day, and it's as it was
  return s.last_set > s.last_rise;
}

static bool within(Pt p, int32_t r) {
  int32_t x = p.x - MIDDLE.x, y = p.y - MIDDLE.y;
  return x * x + y * y < r * r;
}
static bool seen(Pt p) { return within(p, SEEN); }

bool life_ripples(GContext *ctx, Pt corner, const Weather *w, int ms, bool dark) {
  ChartShape s;
  bool any = false;
  if (!ms || !w->wind) return false;
  int lasts = SLOW - w->wind * MS_PER_KNOT;
  if (lasts < QUICK) lasts = QUICK;
  int32_t to = DEG((w->wind_from + 180) % 360);
  for (int at = 0; chart_next(&at, &s);) {
    if (s.kind != CHART_WAVES) continue;
    for (int i = 0; i < s.n; i++) {
      Pt p = chart_point(corner, &s, i);
      int gone = ms - i * APART_MS % lasts; // each begins in its turn
      if (!seen(p)) continue;
      any = true;
      if (gone <= 0) continue;
      int32_t along = motion_pass(gone, lasts, lasts, NULL), rises = CREST_WIDE * sin_lookup(TRIG_MAX_ANGLE / 2 * along / 1000) / TRIG_MAX_RATIO;
      p = paint_polar(p, DRIFT * (along - 500) / 1000 - CREST, to);
      paint_arc(ctx, p, CREST, to - rises + TRIG_MAX_ANGLE, to + rises + TRIG_MAX_ANGLE, 3 * PX / 2, dark ? GColorBlueMoon : GColorPictonBlue);
    }
  }
  return any;
}

static int32_t apart(Pt a, Pt b) { // near enough, for so short a way
  int32_t x = abs(a.x - b.x), y = abs(a.y - b.y);
  return x > y ? x + y * 3 / 8 : y + x * 3 / 8;
}

bool life_ferries(GContext *ctx, Pt corner, const State *st, bool dark) {
  static const Pt kHull[] = { PT(0, -6), PT(2.5, -3), PT(2.5, 3), PT(0, 6), PT(-2.5, 3), PT(-2.5, -3) }; // either end's its bow
  ChartShape s;
  bool any = false;
  if (!st->ms) return false;
  for (int at = 0; chart_next(&at, &s);) {
    if (s.kind != CHART_FERRY || s.n < 2) continue;
    any = true;
    int32_t length = 0;
    for (int i = 1; i < s.n; i++) length += apart(chart_point(corner, &s, i - 1), chart_point(corner, &s, i));
    // There and back all day, with a wait at each end; so it's somewhere else each time the light comes on.
    int32_t way = length * 1000 / FERRY_SPEED, once = way + FERRY_WAITS * 1000;
    int32_t t = ((int64_t)st->lit * 1000 + st->ms) % (2 * once), gone = t % once;
    if (gone > way) gone = way;
    if (t >= once) gone = way - gone;
    int32_t left = (int64_t)length * gone / (way ? way : 1);
    for (int i = 1; i < s.n; i++) {
      Pt a = chart_point(corner, &s, i - 1), b = chart_point(corner, &s, i);
      int32_t leg = apart(a, b);
      if (left > leg && i < s.n - 1) {
        left -= leg;
        continue;
      }
      if (leg) {
        if (left > leg) left = leg;
        Pt p = { a.x + (b.x - a.x) * left / leg, a.y + (b.y - a.y) * left / leg };
        paint_shape(ctx, kHull, ARRAY_LENGTH(kHull), p, atan2_lookup((b.x - a.x) / 4, (a.y - b.y) / 4), GColorWhite, PX, dark ? GColorBlack : GColorDukeBlue);
        paint_disc(ctx, p, 5 * PX / 4, GColorChromeYellow); // its funnel
      }
      break;
    }
  }
  return any;
}

bool life_beacons(GContext *ctx, Pt corner, int ms) {
  ChartShape s;
  int i = 0;
  if (!ms) return false;
  for (int at = 0; chart_next(&at, &s);) {
    if (s.kind != CHART_AIRPORT || !(s.points[3] & CHART_BEACON)) continue;
    int now = ms + i++ * FLASHES_APART;
    int32_t bright = motion_nudge(now % FLASH_EVERY, 110, 90, 260, FLASH);
    if (bright) paint_disc(ctx, chart_point(corner, &s, 0), bright, now / FLASH_EVERY % 2 ? GColorGreen : GColorWhite);
  }
  return i;
}

// The runway whose turn it is, by its airport's place in what's seen: false if there's none. `count` is how many there are.
static bool runway(Pt corner, int turn, int *count, Pt *at, int *heading) {
  ChartShape s;
  *count = 0;
  for (int i = 0; chart_next(&i, &s);) {
    if (s.kind != CHART_AIRPORT || s.points[2] >= 180) continue;
    *at = chart_point(corner, &s, 0);
    *heading = s.points[2];
    if (seen(*at) && (*count)++ == turn) return true;
  }
  return false;
}

bool life_plane(GContext *ctx, Pt corner, const Weather *w, const State *st) {
  int count, heading;
  Pt port;
  if (!st->ms) return false;
  runway(corner, -1, &count, &port, &heading);
  if (!count || !runway(corner, (st->lit / 60 + st->ms / PLANE_EVERY) % count, &count, &port, &heading)) return false;
  int off = (heading - w->wind_from + 360) % 360, ms = st->ms % PLANE_EVERY;
  if (w->wind && off > 90 && off < 270) heading += 180; // into the wind
  int32_t final = 0;
  while (within(paint_polar(port, -final, DEG(heading)), OUTSIDE)) final += 8 * PX;
  int lands = final * 1000 / PLANE_SPEED, rolls = ms - lands;
  if (rolls > ROLL_FOR) return true;
  int32_t along = rolls < 0 ? rolls * PLANE_SPEED / 1000 : ROLLOUT * rolls / ROLL_FOR;
  int size = rolls < 0 ? PLANE_NEAR - (PLANE_FAR - PLANE_NEAR) * rolls / lands : PLANE_NEAR;
  plane_draw(ctx, paint_polar(port, along, DEG(heading)), DEG(heading), size, PX, GColorWhite);
  return true;
}
