#pragma once
#include "lap.h"

// Low weather: a gray veil over the face, and the lights an airport has on in it. Each step is how low it is, 1 to 3 (data.h), 0 for
// not; `ms` has it drift (core/motion.h).
typedef struct { int fog, layer; bool broken; } Low; // low visibility, and a low ceiling: overcast, or broken with gaps in it

// Takes what's drawn so far as what the veil is to keep clear of, and then the screen is black again.
void low_clear(GContext *ctx);
// Fog closes in on the plane, and a ceiling comes down from the top. What's kept clear has a black edge. The runway gets half at most.
void low_veil(GContext *ctx, Pt plane, Low low, GRect runway, int ms);
// Round the rim: whole for overcast, in parts for broken, and soft for fog alone. What's in LOW_RING_ROOM px of the middle is clear of it.
#define LOW_RING_ROOM 121
void low_ring(GContext *ctx, Low low);
// Light in the air round a lamp, out to `r` px.
void low_glow(GContext *ctx, Pt at, int r, GColor color);
// The airport's beacon, up and to the left of the runway.
void low_beacon(GContext *ctx, int ms);
