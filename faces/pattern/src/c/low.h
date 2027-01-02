#pragma once
#include "lap.h"

// Low weather: fog, clouds, and the lights an airport has on in it. `step` is how far it's under the wearer's limit, 1 to 3 (data.h);
// `ms` has it drift (core/motion.h).

// Hides what's been drawn of the lap, the more the farther it is from the plane, in fog that stays off what's inside the lap and under it.
void low_fog(GContext *ctx, Pt plane, int step, int ms);
// Clouds over the lap, but never over the plane, the runway or what there is to read.
void low_clouds(GContext *ctx, Pt plane, int step, int ms);
// Light in the air round a lamp, out to `r` px.
void low_glow(GContext *ctx, Pt at, int r, GColor color);
// The airport's beacon, up and to the left of the runway.
void low_beacon(GContext *ctx, int ms);
