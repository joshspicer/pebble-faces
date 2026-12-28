#include "sock.h"
#include "core/motion.h"

#define BANDS 5
#define KNOTS 3             // to a band; 15 kt hold a windsock straight out (FAA AC 150/5345-27)
#define BAND (6 * PX)
#define LIMP (3 * PX)       // a limp band's length
#define MOUTH (12 * PX)     // across
#define TIP (7 * PX)
#define DROOP DEG(15)       // each limp band from the one before
#define SLOWEST 2000        // ms a wave takes in the least wind,
#define QUICKEST 480        // and in this much
#define STRONG 35           // kt
#define GUSTS 2600          // ms from one to the next, and it kicks for so many
#define KICK 1000

void sock_draw(GContext *ctx, Pt at, int32_t to, int wind, int gust, int ms) {
  int full = (wind + KNOTS / 2) / KNOTS, strong = wind < STRONG ? wind : STRONG;
  full = full < 1 ? 1 : full > BANDS ? BANDS : full;
  int period = SLOWEST - (SLOWEST - QUICKEST) * strong / STRONG;
  int32_t sway = DEG(14 - 8 * strong / STRONG), kick = gust > wind ? motion_nudge(motion_pass(ms, GUSTS, KICK, NULL), 150, 100, 700, DEG(22)) : 0;
  Pt joint = paint_polar(at, -(full * BAND + (BANDS - full) * LIMP) / 2, to);
  Pt pole = joint;
  for (int i = 0; i < BANDS; i++) {
    bool limp = i >= full;
    int32_t angle = to + motion_wave(ms, period, i * DEG(55), (sway + kick) * (i + 1) / BANDS * (limp ? 2 : 1)) + (limp ? (i - full + 1) * DROOP : 0);
    int32_t near = MOUTH - (MOUTH - TIP) * i / BANDS, far = MOUTH - (MOUTH - TIP) * (i + 1) / BANDS;
    if (limp) near = far = 3 * PX;
    Pt next = paint_polar(joint, limp ? LIMP : BAND, angle);
    Pt cloth[] = { paint_polar(joint, near / 2, angle - DEG(90)), paint_polar(next, far / 2, angle - DEG(90)),
                   paint_polar(next, far / 2, angle + DEG(90)), paint_polar(joint, near / 2, angle + DEG(90)) };
    paint_fill(ctx, cloth, 4, limp ? GColorLightGray : i % 2 ? GColorWhite : GColorOrange);
    joint = next;
  }
  paint_disc(ctx, pole, 3 * PX, GColorWhite);
}
