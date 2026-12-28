#pragma once
#include "core/paint.h"

// The lap: a rounded box round the screen's middle, flown clockwise from the middle of the runway at the top, or with `flip` the other
// way round.
#define LAP_TOP 57          // px: the runway's middle, and the leg opposite it
#define LAP_BOTTOM 193

typedef struct { Pt at; int32_t heading; } Place;

// Where it is `minute` minutes into the lap, `ahead` units further on.
Place lap_place(int minute, int32_t ahead, bool flip);
// The line flown, from the start to a minute.
void lap_line(GContext *ctx, int minute, int32_t width, bool flip, GColor color);
