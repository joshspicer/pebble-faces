#pragma once
#include "core/app.h"
#include "core/chart.h"

// What's on the chart besides the land: the weather at its airports, their beacons at night, and a little life while the backlight is on: a
// plane that lands into the wind, ferries on their real routes, and ripples that go with the wind. None of it is live traffic. Each says
// whether the chart has any.

// The weather, from fields of DATA (src/pkjs/sky.js) that were true at `at`; what's too old by now is left out.
typedef struct {
  char sky[24];         // a letter for each of the chart's airports, for ChartLook
  int wind_from, wind;  // true degrees; knots, 0 for a calm or none known
} Weather;
Weather life_weather(const char *wind, const char *airports, time_t at, time_t now);

// Whether it's night where the chart is, by SUN. Once the phone's been away for longer than that goes, as it was at this time of day.
bool life_night(time_t now);

bool life_ripples(GContext *ctx, Pt corner, const Weather *w, int ms, bool dark);
bool life_ferries(GContext *ctx, Pt corner, const State *st, bool dark);
bool life_beacons(GContext *ctx, Pt corner, int ms);
bool life_plane(GContext *ctx, Pt corner, const Weather *w, const State *st);
