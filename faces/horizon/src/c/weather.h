#pragma once
#include "core/paint.h"

// The sky for the hour it is, from what the phone sent (DATA, pkjs/skies.js); UNSAID and no moon once that runs out.
typedef enum { UNSAID, CLEAR, FEW, SOME, OVERCAST, FOG, RAIN, SNOW, THUNDER } Weather;
typedef struct {
  Weather weather;
  bool south;               // of the equator
  int moon;                 // thousandths from its rising to its setting; -1 while it's down
} SkyNow;
SkyNow sky_now(time_t now);

// It, between the top of the screen and the horizon (px), its colours for the `day` or the night. `ms` is how long it has been
// moving (State.ms): clouds drift, rain and snow fall.
void weather_draw(GContext *ctx, Weather w, int horizon, bool day, time_t now, int ms);
static inline bool weather_grey(Weather w) { return w >= OVERCAST; } // the sky behind the clouds
