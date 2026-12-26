#pragma once
#include "paint.h"

// A small high-wing aeroplane from above, `size` hundredths of 60 px across, its nose at `angle`, over a black keyline
// of `key` units if there's something behind it.
void plane_draw(GContext *ctx, Pt c, int32_t angle, int size, int32_t key, GColor color);
