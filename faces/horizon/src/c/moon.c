#include "moon.h"

// The mean moon, within about half a day of the real one: new on 2000-01-06 at 18:14 UTC and every 29.530589 days since
// (Meeus, Astronomical Algorithms, 2nd ed., ch. 49).
#define NEW_MOON 947182440
#define MONTH 2551443 // seconds
#define SIDE 16       // points down each edge of its lit part

int32_t moon_phase(time_t now) { return (int32_t)((int64_t)((now - NEW_MOON) % MONTH) * TRIG_MAX_ANGLE / MONTH); }

void moon_draw(GContext *ctx, Pt c, int32_t r, int32_t phase, bool south) {
  Pt lit[2 * SIDE];
  bool waxing = phase < TRIG_MAX_ANGLE / 2;
  int side = waxing != south ? 1 : -1;
  int32_t bend = cos_lookup(phase); // where the shadow's edge is, from the lit side's rim at new to the far one at full
  for (int i = 0; i < SIDE; i++) {
    int32_t a = TRIG_MAX_ANGLE / 2 * i / (SIDE - 1), x = r * sin_lookup(a) / TRIG_MAX_RATIO, y = c.y - r * cos_lookup(a) / TRIG_MAX_RATIO;
    lit[i] = (Pt){ c.x + side * x, y };
    lit[2 * SIDE - 1 - i] = (Pt){ c.x + side * (int32_t)((int64_t)x * bend / TRIG_MAX_RATIO), y };
  }
  paint_disc(ctx, c, r, GColorDarkGray);
  paint_fill(ctx, lit, 2 * SIDE, GColorPastelYellow);
}
