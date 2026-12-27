#pragma once
#include <pebble.h>

// What's coming and what's near, against the wearer's limits: DATA, as src/pkjs/ahead.js writes it.
typedef enum { WIND, CROSS, GUST, COLUMNS } Column; // knots: steady; across the runway, gusts and all; the gusts over the steady wind
#define UNKNOWN (-1)

// The wearer's limits, 0 for one that isn't set.
void ahead_limits(int limits[COLUMNS]);

// The worst the forecast gives in the next six hours, or through the end of a lesson that starts in them; UNKNOWN without a forecast,
// or with one that should have been replaced by now. `from` is the hour each first goes over its limit, 0 if it doesn't.
typedef struct { int worst[COLUMNS]; time_t from[COLUMNS]; } Ahead;
Ahead ahead_forecast(time_t now, const int limits[COLUMNS]);

// The worst of the current reports near the airport, and whose each is. False if there are none, or they're old.
typedef struct { int worst[COLUMNS]; char airport[COLUMNS][5]; } Near;
bool ahead_near(time_t now, Near *out);
