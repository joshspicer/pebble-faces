#pragma once
#include "core/paint.h"

// How far round the moon is from new, TRIG_MAX_ANGLE a month: full at half.
int32_t moon_phase(time_t now);
// The moon at c, its lit side as the northern half of the world sees it, or the southern.
void moon_draw(GContext *ctx, Pt c, int32_t r, int32_t phase, bool south);
