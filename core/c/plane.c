#include "plane.h"

#define HALF 10
static const Pt kHalf[HALF] = { PT(0, -24), PT(4, -20), PT(4.5, -12), PT(30, -10), PT(30, -1), PT(4, 1), PT(2.5, 15),
                                PT(11, 17), PT(11, 22), PT(0, 23) }; // its right side, nose to tail

void plane_draw(GContext *ctx, Pt c, int32_t angle, int size, int32_t key, GColor color) {
  Pt pts[2 * HALF];
  for (int i = 0; i < HALF; i++) {
    pts[i] = (Pt){ kHalf[i].x * size / 100, kHalf[i].y * size / 100 };
    pts[2 * HALF - 1 - i] = (Pt){ -pts[i].x, pts[i].y };
  }
  paint_shape(ctx, pts, 2 * HALF, c, angle, color, key, GColorBlack);
}
